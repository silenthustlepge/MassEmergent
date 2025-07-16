import eventEmitter from '@/lib/events';
import type { StreamEvent } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const stream = new ReadableStream({
    start(controller) {
      const onStream = (data: StreamEvent) => {
        controller.enqueue(`data: ${JSON.stringify(data)}\n\n`);
      };

      eventEmitter.on('stream', onStream);

      // Clean up the listener when the connection is closed
      controller.signal.addEventListener('abort', () => {
        eventEmitter.removeListener('stream', onStream);
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
