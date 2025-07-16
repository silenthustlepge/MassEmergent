
import { faker } from '@faker-js/faker';
import { JSDOM } from 'jsdom';
import eventEmitter from '@/lib/events';
import type { ProgressUpdate, StreamEvent } from '@/types';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  APP_REDIRECT_URL,
  TEMP_MAIL_API_BASE_URL,
} from '@/lib/constants';
import { logger } from '@/lib/logger';
import { createClient } from '@supabase/supabase-js';
import { addAccount, initDb, updateAccount } from '@/lib/db';

const emitProgress = (progress: ProgressUpdate) => {
  const event: StreamEvent = { type: 'progress', data: progress };
  eventEmitter.emit('stream', event);
};

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function generateTempEmail(): Promise<string> {
    try {
        const tempMailApiBase = process.env.NEXT_PUBLIC_TEMP_MAIL_API_BASE_URL || TEMP_MAIL_API_BASE_URL;
        const response = await fetch(`${tempMailApiBase}/api/emails`, {
            method: 'POST',
        });
        if (!response.ok) {
            throw new Error(`Failed to generate temp email: ${response.statusText}`);
        }
        const data = await response.json();
        if (!data.email) {
            throw new Error('API did not return an email address.');
        }
        return data.email;
    } catch (error) {
        logger.error('Could not generate temp email from API.', error);
        // Fallback to a locally generated one if the API fails
        const domain = "qejjyl.com";
        const name = faker.internet.userName().toLowerCase().replace(/[^a-z0-9]/g, '');
        return `${name}@${domain}`;
    }
}

export async function createAccount() {
  let accountId: number = -1;
  let email: string = '';
  try {
    await initDb();
    logger.info('Database initialized for new account creation.');

    email = await generateTempEmail();
    const password = faker.internet.password({ length: 12, prefix: 'aA1!' });
    const fullName = faker.person.fullName();

    // Start progress with a temporary ID until we get a real one
    const tempId = Date.now();
    emitProgress({ accountId: tempId, email, status: 'pending', message: 'Starting...' });
    const pendingAccount = await addAccount({ email, password, full_name: fullName, status: 'pending' });
    accountId = pendingAccount.id;

    logger.info(`Account record created in DB with ID: ${accountId}`, { email, fullName });

    await delay(500);

    emitProgress({ accountId, email, status: 'credentials_generated', message: 'Generated credentials' });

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
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Awaiting verification' });

    await updateAccount(accountId, { status: 'pending_verification' });
    logger.info(`Account ID ${accountId} updated to 'pending_verification' in DB.`);

    const finalAccount = { ...pendingAccount, status: 'pending_verification' as const };
    eventEmitter.emit('stream', { type: 'account_created', data: finalAccount });

    // Wait for email delivery and retry fetching messages
    const tempMailApiBase = process.env.NEXT_PUBLIC_TEMP_MAIL_API_BASE_URL || TEMP_MAIL_API_BASE_URL;
    let messages = [];
    let attempts = 0;
    const maxAttempts = 10;
    const delayMs = 3000;
    while (attempts < maxAttempts) {
      await delay(delayMs);
      const messagesRes = await fetch(`${tempMailApiBase}/api/emails/${email}/messages`);
      messages = await messagesRes.json();
      if (messages.length > 0 && messages[0].body) {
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
          await updateAccount(accountId, { status: 'verified' });
          emitProgress({ accountId, email, status: 'verified', message: 'Account verified!' });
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

          await updateAccount(accountId, {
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

    return { success: true, accountId, email };
  } catch (error: any) {
    const errorMessage = error.message || 'An unknown error occurred.';
    logger.error('Account creation failed.', errorMessage);
    if (accountId !== -1) {
      await updateAccount(accountId, { status: 'failed' });
      emitProgress({ accountId, email, status: 'failed', message: errorMessage });
    }
    return { success: false, accountId, email, error: errorMessage };
  }


}

