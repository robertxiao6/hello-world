/**
 * Logger Utility - Pino-based structured logging
 */

import pino from 'pino';
import { randomUUID } from 'crypto';

const logLevel = process.env.LOG_LEVEL || 'info';
const isDev = process.env.NODE_ENV !== 'production';

export const logger = pino({
  level: logLevel,
  transport: isDev
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  base: {
    service: 'legal-research-agent',
    version: process.env.npm_package_version || '1.0.0',
  },
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export interface RequestContext {
  requestId: string;
  sessionId?: string;
  userId?: string;
  source?: string;
}

export function createRequestLogger(context: Partial<RequestContext> = {}) {
  const requestId = context.requestId || randomUUID();
  return logger.child({
    requestId,
    ...context,
  });
}

export function createServerLogger(serverName: string) {
  return logger.child({ server: serverName });
}

export function logApiCall(
  log: pino.Logger,
  api: string,
  method: string,
  params: Record<string, unknown>,
  startTime: number
) {
  const duration = Date.now() - startTime;
  log.info({
    type: 'api_call',
    api,
    method,
    params: sanitizeParams(params),
    duration,
  });
}

export function logApiError(
  log: pino.Logger,
  api: string,
  method: string,
  error: Error,
  params: Record<string, unknown>
) {
  log.error({
    type: 'api_error',
    api,
    method,
    params: sanitizeParams(params),
    error: {
      name: error.name,
      message: error.message,
      stack: isDev ? error.stack : undefined,
    },
  });
}

export function logToolExecution(
  log: pino.Logger,
  tool: string,
  params: Record<string, unknown>,
  success: boolean,
  duration: number,
  resultCount?: number
) {
  log.info({
    type: 'tool_execution',
    tool,
    params: sanitizeParams(params),
    success,
    duration,
    resultCount,
  });
}

// Remove sensitive data from logged params
function sanitizeParams(params: Record<string, unknown>): Record<string, unknown> {
  const sensitiveKeys = ['password', 'token', 'apiKey', 'secret', 'authorization', 'cookie'];
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(params)) {
    if (sensitiveKeys.some((sk) => key.toLowerCase().includes(sk))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeParams(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

export default logger;
