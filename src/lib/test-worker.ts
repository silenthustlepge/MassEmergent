// To run this test script, use the command:
// npx tsx src/lib/test-worker.ts

import { createAccount } from './worker';
import { logger } from './logger';

async function runTest() {
  logger.info('--- Starting Account Creation Test ---');
  try {
    const result = await createAccount();
    logger.info('--- Test Account Creation SUCCESS ---', result);
  } catch (error) {
    logger.error('--- Test Account Creation FAILED ---', error);
  } finally {
    logger.info('--- Test Finished ---');
    // Exit the process to ensure the command line tool terminates.
    process.exit();
  }
}

runTest();
