type LogLevel = 'info' | 'warn' | 'error';

interface LogEntry {
  readonly level: LogLevel;
  readonly event: string;
  readonly timestamp: string;
  readonly context?: Record<string, unknown>;
}

function emit(level: LogLevel, event: string, context?: Record<string, unknown>): void {
  const entry: LogEntry = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...(context ? { context } : {}),
  };
  const line = `${JSON.stringify(entry)}\n`;
  if (level === 'error') {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

export const logger = {
  info(event: string, context?: Record<string, unknown>): void {
    emit('info', event, context);
  },
  warn(event: string, context?: Record<string, unknown>): void {
    emit('warn', event, context);
  },
  error(event: string, context?: Record<string, unknown>): void {
    emit('error', event, context);
  },
};
