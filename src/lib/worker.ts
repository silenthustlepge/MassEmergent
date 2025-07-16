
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
} from '@/lib/constants';
import { logger } from '@/lib/logger';
import {createClient} from '@supabase/supabase-js';

const emitProgress = (progress: ProgressUpdate) => {
  const event: StreamEvent = { type: 'progress', data: progress };
  eventEmitter.emit('stream', event);
};

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

async function getAvailableDomains(): Promise<string[]> {
    try {
        const response = await fetch(`${TEMP_MAIL_API_BASE_URL}/domains`);
        if (!response.ok) {
            throw new Error(`Failed to fetch domains: ${response.statusText}`);
        }
        const domains = await response.json();
        if (!Array.isArray(domains) || domains.length === 0) {
            throw new Error("No domains returned from API.");
        }
        return domains;
    } catch (error) {
        logger.error('Could not fetch domains from API.', error);
        return ['mail-temp.com', 'tempinbox.xyz', 'etempmail.com'];
    }
}

async function generateTempEmail() {
  const domains = await getAvailableDomains();
  const name = faker.internet.userName().toLowerCase().replace(/[^a-z0-9]/g, '');
  const domain = domains[Math.floor(Math.random() * domains.length)];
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

    return { success: true, accountId, email };

  } catch (error: any) {
    const errorMessage = error.message || 'An unknown error occurred.';
    const context = { accountId, email };
    logger.error('Failed to create account', error, context);
    
    if (accountId !== -1) {
      try {
        await updateAccount(accountId, { status: 'failed' });
        emitProgress({ accountId, email, status: 'failed', message: errorMessage });
      } catch (dbError) {
        logger.error('Failed to update account status to FAILED', dbError, context);
        // Fallback emit if DB update fails
        emitProgress({ accountId: accountId || Date.now(), email, status: 'failed', message: `DB update failed: ${dbError}` });
      }
    } else {
        // This handles cases where account was never even added to the DB
        emitProgress({ accountId: Date.now(), email: email || 'unknown', status: 'failed', message: errorMessage });
    }
    return { success: false, message: errorMessage };
  }
}
