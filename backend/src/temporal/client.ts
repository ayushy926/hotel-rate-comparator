import { randomUUID } from 'node:crypto';
import { Client, Connection, WorkflowFailedError } from '@temporalio/client';
import { CancelledFailure } from '@temporalio/common';
import type { SearchHotelsRequest, SearchHotelsResult } from '../types/hotel';
import { logger } from '../utils/logger';
import { searchHotelsWorkflow } from './workflows';

export interface HotelSearchExecution {
  readonly result: SearchHotelsResult;
  readonly workflowId: string;
  readonly durationMs: number;
}

export interface HotelSearchExecutor {
  searchHotels(
    input: SearchHotelsRequest,
    options?: { readonly signal?: AbortSignal },
  ): Promise<HotelSearchExecution>;
  close(): Promise<void>;
}

export class TemporalHotelSearchExecutor implements HotelSearchExecutor {
  private clientPromise: Promise<{ connection: Connection; client: Client }> | null = null;

  constructor(
    private readonly address: string,
    private readonly namespace: string,
    private readonly taskQueue: string,
    private readonly supplierTimeoutMs: number,
  ) {}

  private async getClient(): Promise<Client> {
    if (!this.clientPromise) {
      this.clientPromise = Connection.connect({ address: this.address }).then((connection) => ({
        connection,
        client: new Client({ connection, namespace: this.namespace }),
      }));
    }
    try {
      const { client } = await this.clientPromise;
      return client;
    } catch (err) {
      this.clientPromise = null;
      throw err;
    }
  }

  async searchHotels(
    input: SearchHotelsRequest,
    options?: { readonly signal?: AbortSignal },
  ): Promise<HotelSearchExecution> {
    const client = await this.getClient();
    const workflowId = `hotel-search-${randomUUID()}`;
    const startedAt = Date.now();

    const handle = await client.workflow.start(searchHotelsWorkflow, {
      taskQueue: this.taskQueue,
      workflowId,
      args: [input, { supplierTimeoutMs: this.supplierTimeoutMs }],
    });

    logger.info('workflow_started', { workflowId, city: input.city });

    const onAbort = (): void => {
      logger.info('workflow_cancel_requested', { workflowId });
      handle.cancel().catch((err: unknown) => {
        logger.warn('workflow_cancel_error', {
          workflowId,
          message: err instanceof Error ? err.message : String(err),
        });
      });
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        onAbort();
      } else {
        options.signal.addEventListener('abort', onAbort, { once: true });
      }
    }

    try {
      const result = await handle.result();
      const durationMs = Date.now() - startedAt;
      logger.info('workflow_completed', { workflowId, kind: result.kind, durationMs });
      return { result, workflowId, durationMs };
    } catch (err: unknown) {
      if (err instanceof WorkflowFailedError && err.cause instanceof CancelledFailure) {
        logger.info('workflow_cancelled', { workflowId });
        throw new RequestCancelledError('Hotel search was cancelled');
      }
      throw err;
    } finally {
      options?.signal?.removeEventListener('abort', onAbort);
    }
  }

  async close(): Promise<void> {
    if (!this.clientPromise) {
      return;
    }
    const current = this.clientPromise;
    this.clientPromise = null;
    try {
      const { connection } = await current;
      await connection.close();
    } catch {
      // Connection failed to open; nothing to close
    }
  }
}

export class RequestCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestCancelledError';
  }
}
