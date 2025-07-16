'use server';

import { faker } from '@faker-js/faker';
import { addAccount, initDb, updateAccount } from '@/lib/db';
import eventEmitter from '@/lib/events';
import type { ProgressUpdate, StreamEvent } from '@/types';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  APP_REDIRECT_URL,
  TEMP_MAIL_API_BASE_URL,
  TEMP_MAIL_DOMAINS
} from '@/lib/constants';
import { logger } from '@/lib/logger';

const emitProgress = (progress: ProgressUpdate) => {
  const event: StreamEvent = { type: 'progress', data: progress };
  eventEmitter.emit('stream', event);
};

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function generateTempEmail() {
  const name = faker.internet.userName().toLowerCase().replace(/[^a-z0-9]/g, '');
  const domain = TEMP_MAIL_DOMAINS[Math.floor(Math.random() * TEMP_MAIL_DOMAINS.length)];
  return `${name}@${domain}`;
}

async function fetchVerificationLink(email: string): Promise<string | null> {
    const pollInterval = 3000;
    const maxDuration = 90000;
    const startTime = Date.now();
    
    logger.info(`Starting to poll for verification link for ${email}`);

    while (Date.now() - startTime < maxDuration) {
        try {
            const res = await fetch(`${TEMP_MAIL_API_BASE_URL}/emails/${email}/messages`);
            if (res.ok) {
                const messages: { body: string }[] = await res.json();
                if (messages.length > 0) {
                    logger.info(`Found ${messages.length} email(s) for ${email}.`);
                    const verificationEmailBody = messages[0].body;
                    const linkRegex = /(https:\/\/snksxwkyumhdykyrhhch\.supabase\.co\/auth\/v1\/verify\?[^\s"<>]+)/;
                    const match = verificationEmailBody.match(linkRegex);
                    if (match && match[0]) {
                        const link = match[0].replace(/&amp;/g, '&');
                        logger.info(`Found verification link for ${email}: ${link}`);
                        return link;
                    } else {
                        logger.warn(`Email found for ${email}, but no verification link found in body.`, { body: verificationEmailBody });
                    }
                }
            } else {
                 logger.warn(`Non-OK response when fetching emails for ${email}`, { status: res.status });
            }
        } catch (error) {
            logger.error(`Error polling emails for ${email}:`, error);
        }
        await delay(pollInterval);
    }
    logger.warn(`Polling timed out for ${email} after ${maxDuration}ms.`);
    return null;
}

export async function createAccount() {
  let accountId: number | undefined;
  let email: string | undefined;

  try {
    await initDb();
    logger.info('Database initialized for new account creation.');

    email = await generateTempEmail();
    const password = faker.internet.password({ length: 12, prefix: 'aA1!' });
    const fullName = faker.person.fullName();
    
    logger.info('Generated new account details.', { email, fullName });

    const account = await addAccount({ email, password, full_name: fullName, status: 'pending' });
    accountId = account.id;
    logger.info(`Account record created in DB with ID: ${accountId}`);

    emitProgress({ accountId, email, status: 'credentials_generated', message: 'Generated credentials' });

    logger.info(`Attempting Supabase signup for ${email}.`);
    const signupResponse = await fetch(`${SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(APP_REDIRECT_URL)}`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Content-Type': 'application/json;charset=UTF-8',
      },
      body: JSON.stringify({ email, password, data: { full_name: fullName } }),
    });

    if (!signupResponse.ok) {
        const errorData = await signupResponse.json();
        throw new Error(`Signup failed: ${errorData.msg || 'Unknown error'}`);
    }
    
    logger.info(`Supabase signup successful for ${email}. Awaiting verification email.`);
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Polling for verification email...' });
    
    const verificationLink = await fetchVerificationLink(email);

    if (!verificationLink) {
        throw new Error('Could not retrieve verification link.');
    }

    emitProgress({ accountId, email, status: 'email_received', message: 'Verifying account...' });

    logger.info(`Visiting verification link for ${email}.`);
    const verifyResponse = await fetch(verificationLink, { redirect: 'manual' });

    if (verifyResponse.status !== 302) {
        throw new Error(`Verification failed. Expected status 302, got ${verifyResponse.status}`);
    }

    const location = verifyResponse.headers.get('location');
    if (!location) {
        throw new Error('No redirect location found after verification.');
    }
    logger.info(`Successfully verified, redirect location: ${location}`);

    const urlFragment = new URLSearchParams(location.split('#')[1]);
    const accessToken = urlFragment.get('access_token');
    const refreshToken = urlFragment.get('refresh_token');

    if (!accessToken || !refreshToken) {
        throw new Error('Tokens not found in redirect URL.');
    }
    logger.info(`Extracted tokens for ${email}.`);

    await updateAccount(accountId, { status: 'verified', access_token: accessToken, refresh_token: refreshToken });
    logger.info(`Account ID ${accountId} updated to 'verified' in DB.`);
    
    const finalAccount = { ...account, status: 'verified' as const, access_token: accessToken, refresh_token: refreshToken };
    emitProgress({ accountId, email, status: 'verified', message: 'Account successfully verified!' });
    eventEmitter.emit('stream', { type: 'account_created', data: finalAccount });

  } catch (error: any) {
    const context = { accountId, email };
    logger.error('Failed to create account', error, context);
    if (accountId && email) {
      await updateAccount(accountId, { status: 'failed' });
      emitProgress({ accountId, email, status: 'failed', message: error.message || 'An unknown error occurred.' });
    }
  }
}
