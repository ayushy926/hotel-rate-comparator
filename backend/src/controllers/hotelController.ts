import type { Request, Response } from 'express';
import { RequestCancelledError, type HotelSearchExecutor } from '../temporal/client';
import { SearchHotelsRequestSchema } from '../types/hotel';
import { logger } from '../utils/logger';
import { extractErrorMessage } from '../utils/errorMessage';

export function createHotelController(executor: HotelSearchExecutor) {
  return async (req: Request, res: Response) => {
    const parsed = SearchHotelsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid search parameters',
        details: parsed.error.issues,
      });
      return;
    }

    const abortController = new AbortController();
    const onClientClose = (): void => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClientClose);

    try {
      const { result, workflowId, durationMs } = await executor.searchHotels(parsed.data, {
        signal: abortController.signal,
      });

      if (res.writableEnded) {
        return;
      }

      if (result.kind === 'empty') {
        res.status(200).json({
          found: false,
          message: result.message,
          workflowId,
          durationMs,
          supplierSummaries: result.supplierSummaries ?? [],
        });
        return;
      }

      res.status(200).json({
        found: true,
        hotel: result.hotel,
        workflowId,
        durationMs,
        supplierSummaries: result.supplierSummaries ?? [],
      });
    } catch (err: unknown) {
      if (err instanceof RequestCancelledError || abortController.signal.aborted) {
        if (!res.writableEnded) {
          res.status(499).json({ error: 'Request cancelled by client' });
        }
        return;
      }

      const message = extractErrorMessage(err);
      logger.error('search_hotels_failed', { message });
      if (!res.writableEnded) {
        res.status(502).json({ error: message });
      }
    } finally {
      res.off('close', onClientClose);
    }
  };
}
