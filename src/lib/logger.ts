
import fs from 'fs';
import path from 'path';

const logDirectory = path.join(process.cwd(), 'src', 'logs');

// Ensure log directory exists
if (!fs.existsSync(logDirectory)) {
  fs.mkdirSync(logDirectory, { recursive: true });
}

function getLogFilePath() {
  const date = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  return path.join(logDirectory, `app-${date}.log`);
}

function formatLogMessage(level: string, message: string, context?: object): string {
  const timestamp = new Date().toISOString();
  let logMessage = `${timestamp} [${level.toUpperCase()}] - ${message}`;
  if (context) {
    try {
      logMessage += `\n${JSON.stringify(context, null, 2)}`;
    } catch (e) {
      // ignore circular refs
    }
  }
  return logMessage + '\n';
}

function appendToLogFile(message: string) {
  try {
    fs.appendFileSync(getLogFilePath(), message, 'utf8');
  } catch (error) {
    console.error('Failed to write to log file:', error);
  }
}

export const logger = {
  info: (message: string, context?: object) => {
    const formattedMessage = formatLogMessage('info', message, context);
    console.log(message, context || '');
    appendToLogFile(formattedMessage);
  },
  warn: (message: string, context?: object) => {
    const formattedMessage = formatLogMessage('warn', message, context);
    console.warn(message, context || '');
    appendToLogFile(formattedMessage);
  },
  error: (message: string, error?: any, context?: object) => {
    let errContext = { ...context };
    if (error) {
        errContext.error = {
            message: error.message,
            stack: error.stack,
            ...error
        };
    }
    const formattedMessage = formatLogMessage('error', message, errContext);
    console.error(message, errContext);
    appendToLogFile(formattedMessage);
  },
};
