import type { Request, Response, NextFunction } from 'express';
import { extractErrorMessage } from '../utils/errorMessage';
import { logger } from '../utils/logger';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }
    const message = extractErrorMessage(err);
    logger.error('unhandled_http_error', { message });
    if (!res.writableEnded) {
      res.status(500).json({ error: 'Internal server error' });
    }
}
