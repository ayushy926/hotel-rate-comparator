import cors from 'cors';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { WorkflowFailedError } from '@temporalio/client';
import {
  createMockSupplierRouter,
  type SupplierBehaviorOptions,
} from './suppliers/mockSupplierRouter';
import { RequestCancelledError, type HotelSearchExecutor } from './temporal/client';
import { SearchHotelsRequestSchema, UpdateSupplierConfigSchema } from './types/hotel';
import { logger } from './utils/logger';

export interface CreateAppOptions {
  readonly executor: HotelSearchExecutor;
  readonly supplierAConfig?: SupplierBehaviorOptions;
  readonly supplierBConfig?: SupplierBehaviorOptions;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof WorkflowFailedError) {
    if (err.cause instanceof Error && err.cause.message) {
      return err.cause.message;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Unexpected server error';
}

export function createApp(options: CreateAppOptions): {
  app: Express;
  supplierA: ReturnType<typeof createMockSupplierRouter>;
  supplierB: ReturnType<typeof createMockSupplierRouter>;
} {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '16kb' }));

  const supplierA = createMockSupplierRouter('Supplier A', options.supplierAConfig);
  const supplierB = createMockSupplierRouter('Supplier B', options.supplierBConfig);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.use('/supplierA', supplierA.router);
  app.use('/supplierB', supplierB.router);

  app.get('/api/suppliers/config', (_req: Request, res: Response) => {
    res.json({
      supplierA: supplierA.getConfig().mode,
      supplierB: supplierB.getConfig().mode,
    });
  });

  app.post('/api/suppliers/config', (req: Request, res: Response) => {
    const parsed = UpdateSupplierConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid supplier configuration',
      });
      return;
    }

    if (parsed.data.supplierA) {
      const mode = parsed.data.supplierA;
      supplierA.setConfig({
        mode,
        delayMs: mode === 'timeout' ? 7000 : mode === 'delay' ? 1500 : 120,
        failCount: mode === 'flaky' ? 2 : undefined,
      });
      supplierA.resetFlakyCounters();
    }

    if (parsed.data.supplierB) {
      const mode = parsed.data.supplierB;
      supplierB.setConfig({
        mode,
        delayMs: mode === 'timeout' ? 7000 : mode === 'delay' ? 1500 : 180,
        failCount: mode === 'flaky' ? 2 : undefined,
      });
      supplierB.resetFlakyCounters();
    }

    res.json({
      supplierA: supplierA.getConfig().mode,
      supplierB: supplierB.getConfig().mode,
    });
  });

  app.post('/api/search-hotels', async (req: Request, res: Response) => {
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
      const { result, workflowId, durationMs } = await options.executor.searchHotels(parsed.data, {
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
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }
    const message = extractErrorMessage(err);
    logger.error('unhandled_http_error', { message });
    if (!res.writableEnded) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return { app, supplierA, supplierB };
}
