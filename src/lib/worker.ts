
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
  TEMP_MAIL_API_BASE_URL,
} from '@/lib/constants';
import { logger } from '@/lib/logger';
import {createClient} from '@supabase/supabase-js';
import puppeteer from 'puppeteer';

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

async function openLinkInBrowser(url: string) {
    let browser;
    try {
        logger.info(`Launching headless browser to open: ${url}`);
        browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox'], // Required for many server environments
        });
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle2' });
        logger.info(`Successfully opened URL and page loaded.`);
        await page.close();
        await browser.close();
        logger.info('Headless browser closed.');
    } catch (error) {
        logger.error('Error in headless browser operation', error);
        if (browser) {
            await browser.close();
        }
        throw new Error('Failed to verify email using headless browser.');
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
            emailRedirectTo: APP_REDIRECT_URL, 
        }
    });

    if (signupResponse.error) {
        throw new Error(`Signup failed: ${signupResponse.error.message || 'Unknown error'}`);
    }
    logger.info('Supabase signup successful. Awaiting verification.');
    emitProgress({ accountId, email, status: 'verification_link_sent', message: 'Verification email sent' });

    // Step 2: Fetch the verification email from the mock API
    await delay(2000); // Wait for email to "arrive"
    logger.info(`Fetching verification email for ${email} from mock API.`);
    const mailApiUrl = `${TEMP_MAIL_API_BASE_URL}/emails/${email}/messages`;
    const mailResponse = await fetch(mailApiUrl);
    if (!mailResponse.ok) throw new Error('Failed to fetch from mock mail API.');
    const emails = await mailResponse.json();
    if (!emails || emails.length === 0) throw new Error('No email received in mock inbox.');
    
    const emailBody = emails[0].body;
    const verificationLinkMatch = emailBody.match(/href="([^"]*app\.emergent\.sh\/activate[^"]*)"/);
    if (!verificationLinkMatch || !verificationLinkMatch[1]) {
        throw new Error('Could not find verification link in email body.');
    }
    const verificationLink = verificationLinkMatch[1];
    logger.info(`Found verification link: ${verificationLink}`);
    
    emitProgress({ accountId, email, status: 'email_received', message: 'Got verification email' });

    // Step 3: "Click" the link in a headless browser
    await openLinkInBrowser(verificationLink);
    emitProgress({ accountId, email, status: 'email_received', message: 'Clicked verification link' });
    await delay(1000);

    // Step 4: Sign in to get tokens, which now works because the email is confirmed
    logger.info(`Attempting sign-in for ${email} to get session.`);
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });

    if (signInError) {
        throw new Error(`Sign-in after verification failed: ${signInError.message}`);
    }
    if (!signInData.session) {
        throw new Error('Sign-in after verification did not return a session.');
    }
    logger.info(`Successfully signed in for ${email}.`);
    
    const { access_token: accessToken, refresh_token: refreshToken } = signInData.session;
    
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
