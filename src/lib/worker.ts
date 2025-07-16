
'use server';

import { faker } from '@faker-js/faker';
import { addAccount, initDb, updateAccount } from '@/lib/db';
import eventEmitter from '@/lib/events';
import type { ProgressUpdate, StreamEvent } from '@/types';
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  APP_REDIRECT_URL,
  TEMP_MAIL_DOMAINS,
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
    
    const account = await addAccount({ email, password, full_name: fullName, status: 'pending' });
    accountId = account.id;
    logger.info(`Account record created in DB with ID: ${accountId}`, { email, fullName });

    emitProgress({ accountId, email, status: 'pending', message: 'Starting...' });
    
    await delay(500);

    emitProgress({ accountId, email, status: 'credentials_generated', message: 'Generated credentials' });

    logger.info(`Attempting Supabase signup for ${email}.`);
    
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    
    const signupResponse = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: fullName },
            // NOTE: emailRedirectTo is not needed if email confirmation is disabled, but we keep it for good practice.
            emailRedirectTo: APP_REDIRECT_URL, 
        }
    });

    logger.info('Supabase signup response received.', { response: signupResponse });

    if (signupResponse.error) {
        throw new Error(`Signup failed: ${signupResponse.error.message || 'Unknown error'}`);
    }
    
    // IMPORTANT: This check will now pass if "Confirm email" is disabled in Supabase settings.
    if (!signupResponse.data.session) {
        throw new Error("Signup did not return a session object. Please ensure 'Confirm email' is disabled in your Supabase project's auth settings.");
    }

    logger.info(`Supabase signup successful for ${email}. Session created.`);
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Signed up, session created' });
    
    const { access_token: accessToken, refresh_token: refreshToken } = signupResponse.data.session;

    if (!accessToken || !refreshToken) {
        throw new Error('Tokens not found in signup session.');
    }
    logger.info(`Extracted tokens for ${email}.`);
    
    emitProgress({ accountId, email, status: 'email_received', message: 'Verifying account...' });
    await delay(1000); // Simulate finalization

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
