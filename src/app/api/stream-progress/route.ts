import eventEmitter from '@/lib/events';
import type { StreamEvent } from '@/types';
import { NextRequest } from 'next/server';

// This ensures the route is not cached and is always dynamic.
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  console.log('[SSE] New client connected to /api/stream-progress');
  const stream = new ReadableStream({
    start(controller) {
      const onStream = (event: StreamEvent) => {
        try {
          console.log('[SSE] Emitting event:', event);
          controller.enqueue(`data: ${JSON.stringify(event)}\n\n`);
        } catch (e) {
          // This can happen if the client disconnects abruptly.
          console.error('[SSE] Failed to enqueue stream data:', e);
        }
      };

      eventEmitter.on('stream', onStream);
      console.log('[SSE] Listener attached for stream events');

      // Use request.signal to detect when the client closes the connection.
      request.signal?.addEventListener('abort', () => {
        console.log('[SSE] Client disconnected, cleaning up listener and closing stream');
        eventEmitter.removeListener('stream', onStream);
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}