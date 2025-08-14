/**
 * @file This file contains the configuration for different temporary email providers.
 * It allows for easy management of provider URLs and names.
 */

export const PROVIDER_CONFIG: Record<string, { baseUrl: string; name: string }> = {
  'local-9002': {
    baseUrl: 'http://localhost:9002/api',
    name: 'TempMail API (local)',
  },
  'ngrok-406f': {
    baseUrl: 'https://primary-lemming-noble.ngrok-free.app/api',
    name: 'TempMail API (ngrok)',
  },
  local: {
    baseUrl: 'http://localhost:9002/api',
    name: 'TempMail API (local)',
  }, // Fallback for when no provider is selected
};