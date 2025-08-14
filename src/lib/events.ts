// c:\Users\itspr\DailyQuest\Emergent\Mass\MassReg\src\lib\events.ts
import { EventEmitter } from 'events';

// This is a way to declare a new property on the global object in TypeScript.
const globalForEmitter = global as unknown as {
  eventEmitter: EventEmitter | undefined;
};

const eventEmitter =
  globalForEmitter.eventEmitter ?? new EventEmitter();

// Increase listener limit to avoid warnings when many signups are running.
eventEmitter.setMaxListeners(100);

if (process.env.NODE_ENV !== 'production') {
  globalForEmitter.eventEmitter = eventEmitter;
}

export default eventEmitter;
