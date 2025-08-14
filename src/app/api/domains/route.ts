// c:\Users\itspr\DailyQuest\Emergent\Mass\MassReg\src\app\api\domains\route.ts
import { NextResponse } from 'next/server';

const PROVIDERS = [
  { id: 'local-9002', name: 'TempMail API (local)', url: 'http://localhost:9002/api/domains' },
  { id: 'ngrok-406f', name: 'TempMail API (ngrok)', url: 'https://406faacfa400.ngrok-free.app/api/domains' }
];

export async function GET() {
  try {
    const results = await Promise.allSettled(
      PROVIDERS.map(async (provider) => {
        // The ngrok provider is special and doesn't support custom domains,
        // as it's tied to a specific Gmail inbox via Pub/Sub.
        if (provider.id.startsWith('ngrok')) {
          return {
            id: provider.id,
            name: provider.name,
            domains: null, // This tells the UI not to show a domain selector.
          };
        }

        try {
          // Use a short timeout to avoid long waits for unavailable services
          const response = await fetch(provider.url, { cache: 'no-store', signal: AbortSignal.timeout(2000) });
          if (!response.ok) {
            console.warn(`Failed to fetch from ${provider.name}: ${response.statusText}`);
            return null;
          }
          const contentType = response.headers.get('content-type');
          if (!contentType || !contentType.includes('application/json')) {
            const responseText = await response.text();
            console.warn(
              `Received non-JSON response from ${provider.name}. Response body:`,
              responseText.slice(0, 500) // Log first 500 chars
            );
            return null;
          }
          return {
            id: provider.id,
            name: provider.name,
            domains: await response.json(),
          };
        } catch (e) {
          console.warn(`Error fetching from ${provider.name}:`, e);
          return null;
        }
      })
    );

    const providersData = results
      .filter((result): result is PromiseFulfilledResult<{ id: string; name: string; domains: string[] | null }> => result.status === 'fulfilled' && result.value !== null)
      .map(result => result.value);

    return NextResponse.json(providersData);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch domains';
    console.error(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}