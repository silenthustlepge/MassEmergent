
import { faker } from '@faker-js/faker';
import eventEmitter from '@/lib/events';
import type { ProgressUpdate, StreamEvent } from '@/types';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  APP_REDIRECT_URL,
} from '@/lib/constants';
import { logger } from '@/lib/logger';
import { createClient } from '@supabase/supabase-js';
import { addAccount, initDb, updateAccount } from '@/lib/db';
import { PROVIDER_CONFIG } from './provider-config';

const emitProgress = (progress: ProgressUpdate) => {
  const event: StreamEvent = { type: 'progress', data: progress };
  eventEmitter.emit('stream', event);
};

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function generateTempEmail(providerId: string = 'ngrok-406f', domain?: string): Promise<{ email: string, providerId: string, wasFallback: boolean }> {
    try {
        const provider = PROVIDER_CONFIG[providerId] || PROVIDER_CONFIG['ngrok-406f'];

        let body: string | null = null;
        // If a specific domain is chosen, construct a request body.
        // The API supports both 'name' and 'domain'. We'll generate a random name for uniqueness.
        if (domain && domain !== 'random') {
            const name = faker.internet.userName().toLowerCase().replace(/[^a-z0-9_.-]/g, '').substring(0, 20);
            body = JSON.stringify({ name, domain });
        }
        // If no domain is specified (or it's 'random'), body remains null, and the API will generate a fully random address.

        const response = await fetch(`${provider.baseUrl}/emails`, {
            method: 'POST',
            headers: {
                // The ngrok provider requires this header to bypass its warning page.
                // Other providers might ignore it, which is fine.
                // The Content-Type header is only needed if we are sending a body.
                ...(body && { 'Content-Type': 'application/json' }),
                'ngrok-skip-browser-warning': 'true'
            },
            body,
        });
        if (!response.ok) {
            throw new Error(`Failed to generate temp email from ${provider.name}: ${response.statusText}`);
        }
        const data = await response.json();
        if (!data.email) {
            throw new Error('API did not return an email address.');
        }
        return { email: data.email, providerId: providerId, wasFallback: false };
    } catch (error) {
        logger.error('Could not generate temp email from API.', { error, providerId, domain });
        // Fallback to a locally generated one if the API fails
        const fallbackDomain = "fallback.local";
        const name = faker.string.uuid(); // Guarantees uniqueness
        return { email: `${name}@${fallbackDomain}`, providerId: 'fallback', wasFallback: true };
    }
}

const PUBLIC_EMAIL_DOMAINS = new Set(['gmail.com', 'outlook.com', 'yahoo.com', 'hotmail.com', 'aol.com', 'protonmail.com', 'zoho.com']);

function isPublicEmail(email: string): boolean {
    const domain = email.split('@')[1];
    return PUBLIC_EMAIL_DOMAINS.has(domain);
}

export async function createAccount(providerId?: string, domain?: string) {
  // Use a unique negative number as a temporary ID for progress tracking before the real DB ID is available.
  const progressId = -(Date.now() + Math.floor(Math.random() * 1000));
  let dbAccountId: number | null = null;
  let email: string = '';
  try {
    await initDb();
    logger.info('Database initialized for new account creation.');

    emitProgress({ accountId: progressId, email: `Worker ${-progressId}`, status: 'pending', message: 'Generating temp email...' });
    const tempEmail = await generateTempEmail(providerId, domain);
    if (tempEmail.wasFallback) {
      emitProgress({ accountId: progressId, email: `Worker ${-progressId}`, status: 'pending', message: 'Provider failed, using fallback...' });
    }
    email = tempEmail.email;
    const password = faker.internet.password({ length: 12, prefix: 'aA1!' });
    const fullName = faker.person.fullName();

    emitProgress({ accountId: progressId, email, status: 'pending', message: 'Saving to DB...' });
    const pendingAccount = await addAccount({ email, password, full_name: fullName, status: 'pending' });
    dbAccountId = pendingAccount.id;

    logger.info(`Account record created in DB with ID: ${dbAccountId}`, { email, fullName });

    await delay(500);

    emitProgress({ accountId: progressId, email, status: 'credentials_generated', message: 'Generated credentials' });
    emitProgress({ accountId: progressId, email, status: 'pending', message: 'Signing up with Supabase...' });

    logger.info(`Attempting Supabase signup for ${email}.`);

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const signupResponse = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: fullName },
            emailRedirectTo: APP_REDIRECT_URL, 
        }
    });

    logger.info('Supabase signup response received.', { response: signupResponse });

    if (signupResponse.error) {
        throw new Error(`Signup failed: ${signupResponse.error.message || 'Unknown error'}`);
    }

    if (!signupResponse.data.user) {
        throw new Error('Supabase did not return a user object. Signup may have failed.');
    }

    logger.info(`Supabase signup successful for ${email}. Awaiting verification.`);
    emitProgress({ accountId: progressId, email, status: 'verification_link_sent', message: 'Awaiting verification' });

    await updateAccount(dbAccountId, { status: 'pending_verification' });
    logger.info(`Account ID ${dbAccountId} updated to 'pending_verification' in DB.`);

    const finalAccount = { ...pendingAccount, status: 'pending_verification' as const };
    eventEmitter.emit('stream', { type: 'account_created', data: finalAccount });

    // We can poll for the verification email if:
    // 1. It's not a fallback email (wasFallback is false).
    // 2. AND (it's not a public email OR it's a public email being handled by our special ngrok provider).
    const isNgrokProvider = tempEmail.providerId.startsWith('ngrok');
    const canPoll = !tempEmail.wasFallback && (!isPublicEmail(email) || isNgrokProvider);

    if (canPoll) {
        const provider = PROVIDER_CONFIG[tempEmail.providerId];
        if (!provider) throw new Error(`Invalid providerId: ${tempEmail.providerId}`);
        const tempMailApiBase = provider.baseUrl;
        let messages = [];
        let attempts = 0;
        const maxAttempts = 20; // Increased from 10 to 20 for a total wait time of 60 seconds
        const delayMs = 3000;
        while (attempts < maxAttempts) {
          emitProgress({ accountId: progressId, email, status: 'pending_verification', message: `Checking for email (${attempts + 1}/${maxAttempts})` });
          await delay(delayMs);
          const messagesRes = await fetch(`${tempMailApiBase}/emails/${encodeURIComponent(email)}/messages`, {
            headers: { 
              'ngrok-skip-browser-warning': 'true',
              'Accept': 'application/json'
            }
          });
          messages = await messagesRes.json();
          if (messages.length > 0 && messages[0].body) {
            emitProgress({ accountId: progressId, email, status: 'email_received', message: 'Verification email received' });
            break;
          }
          attempts++;
          logger.info(`Waiting for email delivery... attempt ${attempts}`);
        }
        if (messages.length > 0 && messages[0].body) {
          const htmlBody = messages[0].body;
          const match = htmlBody.match(/<a\s+href=["']([^"']+)["'][^>]*>(.*?)<\/a>/i);
          if (match && match[1]) {
            const confirmationUrl = match[1];
            logger.info(`Extracted confirmation URL: ${confirmationUrl}`);
            const verifyRes = await fetch(confirmationUrl);
            if (verifyRes.ok) {
              logger.info('Confirmation URL visited successfully. Marking account as verified.');
              await updateAccount(dbAccountId, { status: 'verified' });
              emitProgress({ accountId: progressId, email, status: 'verified', message: 'Account verified!' });
              // After verification, fetch tokens using password grant
              const tokenRes = await fetch('https://snksxwkyumhdykyrhhch.supabase.co/auth/v1/token?grant_type=password', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json;charset=UTF-8',
                  'apikey': SUPABASE_ANON_KEY
                },
                body: JSON.stringify({
                  email,
                  password,
                  gotrue_meta_security: {}
                })
              });
              const tokenData = await tokenRes.json();

              // Fetch balance using the access token
              let balance = 0;
              try {
                const balanceRes = await fetch('https://api.emergent.sh/credits/balance', {
                  method: 'GET',
                  headers: {
                    'Authorization': `Bearer ${tokenData.access_token}`,
                    'Content-Type': 'application/json'
                  }
                });
                if (balanceRes.ok) {
                  const balanceData = await balanceRes.json();
                  balance = balanceData.ecu_balance ?? 0;
                }
              } catch (err) {
                logger.error('Failed to fetch balance', err);
              }

              await updateAccount(dbAccountId, {
                access_token: tokenData.access_token,
                refresh_token: tokenData.refresh_token,
                user_info: tokenData.user,
                balance
              });
            } else {
              logger.error('Failed to visit confirmation URL.', { status: verifyRes.status });
            }
          } else {
            logger.error('No confirmation URL found in email body.');
          }
        } else {
          logger.error('No message body found for verification after waiting.');
        }
    } else {
        // This covers two cases:
        // 1. A fallback email was used.
        // 2. A public email was used with a standard provider that can't access the inbox.
        if (tempEmail.wasFallback) {
            logger.warn(`Using fallback email for ${email}, cannot fetch verification link.`);
        } else { // This implies isPublicEmail(email) is true and it's not the ngrok provider
            logger.warn(`Email ${email} is from a public provider. Skipping automatic verification. Please verify manually.`);
            emitProgress({ accountId: progressId, email, status: 'pending_verification', message: 'Manual verification required' });
        }
    }

    return { success: true, accountId: dbAccountId, email };
  } catch (error: any) {
    const errorMessage = error?.message || 'An unknown error occurred.';
    logger.error('Account creation failed.', error, { email });
    if (dbAccountId) { // Only update if we have a real DB id
      await updateAccount(dbAccountId, { status: 'failed' });
    }
    // Always use progressId for UI updates
    emitProgress({ accountId: progressId, email, status: 'failed', message: errorMessage });
    return { success: false, accountId: dbAccountId, email, error: errorMessage };
  }


}
