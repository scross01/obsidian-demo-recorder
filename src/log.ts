import { LogLevel } from './types.js';

/** Check if a message at `required` level should be printed given the current logLevel. */
export function shouldLog(current: LogLevel, required: 'normal' | 'verbose'): boolean {
  if (current === 'quiet') return false;
  if (required === 'verbose' && current !== 'verbose') return false;
  return true;
}

/** Create a leveled logger bound to a LogLevel. */
export function createLogger(logLevel: LogLevel) {
  return (level: 'normal' | 'verbose', ...args: any[]) => {
    if (shouldLog(logLevel, level)) {
      console.log(...args);
    }
  };
}
