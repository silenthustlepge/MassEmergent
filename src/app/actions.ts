'use server';

import { createAccount } from '@/lib/worker';
import { getVerifiedAccounts, getAccountLoginDetails, initDb } from '@/lib/db';
import eventEmitter from '@/lib/events';
import { assessDomainSuccessLikelihood, type AssessDomainSuccessLikelihoodOutput } from '@/ai/flows/domain-success-likelihood';

export async function startSignupsAction(count: number) {
  if (count <= 0) {
    return { success: false, message: 'Count must be greater than 0.' };
  }

  // We'll await the signups here to ensure the server process doesn't terminate prematurely.
  // The progress will still be streamed to the client in real-time.
  (async () => {
    try {
      const signupPromises = Array.from({ length: count }, () => createAccount());
      await Promise.allSettled(signupPromises); // Use allSettled to wait for all to finish, even if some fail.
    } catch (error) {
      console.error("Error during signup process:", error);
    } finally {
      // This ensures the client is always notified when the process is complete.
      eventEmitter.emit('stream', { type: 'all_done', message: 'All signups processed.' });
    }
  })();
  
  return { success: true, message: `Started processing ${count} signups.` };
}

export async function getAccountsAction() {
  await initDb();
  return await getVerifiedAccounts();
}

export async function getLoginDetailsAction(accountId: number) {
  return await getAccountLoginDetails(accountId);
}

export async function checkDomainAction(domain: string): Promise<AssessDomainSuccessLikelihoodOutput> {
    return await assessDomainSuccessLikelihood({ domain });
}
