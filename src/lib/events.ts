import { EventEmitter } from 'events';

const eventEmitter = new EventEmitter();
// Increase listener limit to avoid warnings when many signups are running.
eventEmitter.setMaxListeners(100);

export default eventEmitter;
