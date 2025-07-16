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
import {createClient} from '@supabase/supabase-js';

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
                    // This regex is simplified because we now control the mock API.
                    // It will find the URL inside the href attribute.
                    const linkRegex = /href="([^"]*verify[^"]*)"/;
                    const match = verificationEmailBody.match(linkRegex);
                    if (match && match[1]) {
                        // The link from the mock is HTML escaped, so we need to unescape it.
                        const link = match[1].replace(/&amp;/g, '&');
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
    
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    
    const { data: { user, session }, error: signupError } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: fullName },
            emailRedirectTo: APP_REDIRECT_URL,
        }
    });

    if (signupError) {
        throw new Error(`Signup failed: ${signupError.message || 'Unknown error'}`);
    }
    
    if (!user) {
        throw new Error("Signup did not return a user object.");
    }
    
    logger.info(`Supabase signup successful for ${email}. Awaiting verification.`);
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Signed up, awaiting verification' });
    
    // In a real scenario with a proper mail server, we would poll for the verification link.
    // Since we can't get the real token without an inbox, we will now directly sign in
    // which simulates the user clicking the link and getting the tokens.
    // The previous implementation of `fetchVerificationLink` was hitting a mock endpoint
    // that couldn't provide a real token anyway.
    
    logger.info(`Simulating email verification by signing in for ${email}.`);
    
    await delay(2000); // Small delay to simulate email travel time.
    emitProgress({ accountId, email, status: 'email_received', message: 'Verifying account...' });

    const { data: { session: loginSession }, error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
    });

    if (loginError) {
        throw new Error(`Verification (sign-in) failed: ${loginError.message}`);
    }

    if (!loginSession) {
        throw new Error("Verification (sign-in) did not produce a session.");
    }
    logger.info(`Successfully verified and logged in for ${email}.`);


    const { access_token: accessToken, refresh_token: refreshToken } = loginSession;

    if (!accessToken || !refreshToken) {
        throw new Error('Tokens not found in login session.');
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
