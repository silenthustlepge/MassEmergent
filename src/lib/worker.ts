
'use server';

import { faker } from '@faker-js/faker';
import { addAccount, initDb, updateAccount } from '@/lib/db';
import eventEmitter from '@/lib/events';
import type { ProgressUpdate, StreamEvent } from '@/types';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  APP_REDIRECT_URL,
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

export async function createAccount() {
  let accountId: number = -1;
  let email: string = '';

  try {
    await initDb();
    logger.info('Database initialized for new account creation.');

    email = await generateTempEmail();
    const password = faker.internet.password({ length: 12, prefix: 'aA1!' });
    const fullName = faker.person.fullName();
    
    logger.info('Generated new account details.', { email, fullName });

    // Important: We need a temporary accountId for the initial progress update.
    // We'll create a placeholder and then get the real ID after DB insertion.
    const tempAccountId = Date.now();
    emitProgress({ accountId: tempAccountId, email, status: 'pending', message: 'Starting...' });

    const account = await addAccount({ email, password, full_name: fullName, status: 'pending' });
    accountId = account.id;
    logger.info(`Account record created in DB with ID: ${accountId}`);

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
        throw new Error("Signup did not return a user object.");
    }
    
    logger.info(`Supabase signup successful for ${email}. Awaiting verification.`);
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Signed up, awaiting verification' });
    
    logger.info(`Simulating email verification by signing in for ${email}.`);
    
    await delay(2000); 
    emitProgress({ accountId, email, status: 'email_received', message: 'Verifying account...' });

    const loginResponse = await supabase.auth.signInWithPassword({
        email,
        password,
    });

    logger.info('Supabase sign-in response received for verification.', { response: loginResponse });

    if (loginResponse.error) {
        throw new Error(`Verification (sign-in) failed: ${loginResponse.error.message}`);
    }

    if (!loginResponse.data.session) {
        throw new Error("Verification (sign-in) did not produce a session.");
    }
    logger.info(`Successfully verified and logged in for ${email}.`);


    const { access_token: accessToken, refresh_token: refreshToken } = loginResponse.data.session;

    if (!accessToken || !refreshToken) {
        throw new Error('Tokens not found in login session.');
    }
    logger.info(`Extracted tokens for ${email}.`);

    await updateAccount(accountId, { status: 'verified', access_token: accessToken, refresh_token: refreshToken });
    logger.info(`Account ID ${accountId} updated to 'verified' in DB.`);
    
    const finalAccount = { ...account, status: 'verified' as const, access_token: accessToken, refresh_token: refreshToken };
    emitProgress({ accountId, email, status: 'verified', message: 'Account successfully verified!' });
    eventEmitter.emit('stream', { type: 'account_created', data: finalAccount });

    return { success: true, accountId, email };

  } catch (error: any) {
    const context = { accountId, email };
    logger.error('Failed to create account', error, context);
    if (accountId !== -1 && email) {
      try {
        await updateAccount(accountId, { status: 'failed' });
        emitProgress({ accountId, email, status: 'failed', message: error.message || 'An unknown error occurred.' });
      } catch (dbError) {
        logger.error('Failed to update account status to FAILED', dbError, context);
      }
    } else if (email) {
        // Handle case where DB insert failed
        emitProgress({ accountId: Date.now(), email, status: 'failed', message: 'Failed to create DB record.' });
    }
  }
}

    