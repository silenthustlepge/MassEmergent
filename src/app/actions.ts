
'use server';

import { createAccount } from '@/lib/worker';
import { getVerifiedAccounts, getAccountLoginDetails, initDb } from '@/lib/db';
import eventEmitter from '@/lib/events';
import { assessDomainSuccessLikelihood, type AssessDomainSuccessLikelihoodOutput } from '@/ai/flows/domain-success-likelihood';

export async function startSignupsAction(count: number) {
  if (count <= 0) {
    return { success: false, message: 'Count must be greater than 0.' };
  }

  // We await the completion of all signups here to ensure the server process
  // remains active and can stream progress reliably.
  try {
    const signupPromises = Array.from({ length: count }, () => createAccount());
    // Wait for all promises to settle, ensuring all workers finish, success or fail.
    await Promise.allSettled(signupPromises);
  } catch (error) {
    console.error("Error during overall signup process:", error);
  } finally {
    // This ensures the client is always notified when the entire batch is complete.
    eventEmitter.emit('stream', { type: 'all_done', message: 'All signup processes have completed.' });
  }

  return { success: true, message: `Finished processing ${count} signups.` };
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
