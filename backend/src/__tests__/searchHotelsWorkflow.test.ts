import { Context } from '@temporalio/activity';
import { WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, CancelledFailure } from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { bundleWorkflowCode, DefaultLogger, Runtime, Worker, type WorkflowBundleWithSourceMap } from '@temporalio/worker';
import type { SupplierActivities } from '../temporal/activities';
import { searchHotelsWorkflow } from '../temporal/workflows';
import type { SearchHotelsRequest } from '../types/hotel';

const SAMPLE_REQUEST: SearchHotelsRequest = {
  city: 'Paris',
  checkIn: '2026-06-01',
  checkOut: '2026-06-05',
};

describe('searchHotelsWorkflow (Temporal Workflow Tests)', () => {
  let testEnv: TestWorkflowEnvironment;
  let workflowBundle: WorkflowBundleWithSourceMap;

  beforeAll(async () => {
    Runtime.install({
      logger: new DefaultLogger('ERROR'),
    });
    const [env, bundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflowCode({
        workflowsPath: require.resolve('../temporal/workflows'),
      }),
    ]);
    testEnv = env;
    workflowBundle = bundle;
  }, 60000);

  afterAll(async () => {
    await testEnv?.teardown();
  });

  async function runWithActivities<T>(
    activities: SupplierActivities,
    fn: (taskQueue: string) => Promise<T>,
  ): Promise<T> {
    const taskQueue = `test-queue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle,
      activities,
    });
    return worker.runUntil(() => fn(taskQueue));
  }

  describe('Basic Scenarios', () => {
    it('returns Supplier A result when Supplier A is cheaper', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => [
          { hotelId: 'a1', name: 'Hotel Lumiere', price: 140 },
          { hotelId: 'a2', name: 'Hotel Seine', price: 210 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Champs Palace', price: 175 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-a-cheaper-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: { hotelId: 'a1', name: 'Hotel Lumiere', price: 140, supplier: 'Supplier A' },
        }),
      );
    });

    it('returns Supplier B result when Supplier B is cheaper', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => [
          { hotelId: 'a1', name: 'Hotel Lumiere', price: 195 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Montmartre Charm', price: 155 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-b-cheaper-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: { hotelId: 'b1', name: 'Montmartre Charm', price: 155, supplier: 'Supplier B' },
        }),
      );
    });

    it('picks Supplier A deterministically when both suppliers return the same rate', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => [
          { hotelId: 'a1', name: 'Hotel Lumiere', price: 180 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Champs Palace', price: 180 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-same-rate-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: { hotelId: 'a1', name: 'Hotel Lumiere', price: 180, supplier: 'Supplier A' },
        }),
      );
    });

    it('returns Supplier B result when Supplier A fails and Supplier B succeeds', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => {
          throw new Error('Supplier A 500 Internal Server Error');
        },
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Montmartre Charm', price: 170 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-a-fails-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: { hotelId: 'b1', name: 'Montmartre Charm', price: 170, supplier: 'Supplier B' },
        }),
      );
    });

    it('returns an error when both suppliers fail', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => {
          throw new Error('Supplier A unavailable');
        },
        fetchSupplierBHotels: async () => {
          throw new Error('Supplier B unavailable');
        },
      };

      let caughtError: unknown;
      try {
        await runWithActivities(activities, (taskQueue) =>
          testEnv.client.workflow.execute(searchHotelsWorkflow, {
            taskQueue,
            workflowId: `wf-both-fail-${Date.now()}`,
            args: [SAMPLE_REQUEST],
          }),
        );
      } catch (err: unknown) {
        caughtError = err;
      }

      expect(caughtError).toBeInstanceOf(WorkflowFailedError);
      if (caughtError instanceof WorkflowFailedError) {
        expect(caughtError.cause).toBeInstanceOf(ApplicationFailure);
        if (caughtError.cause instanceof ApplicationFailure) {
          expect(caughtError.cause.type).toBe('ALL_SUPPLIERS_FAILED');
        }
      }
    });

    it('uses available result when one supplier returns empty', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => [],
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Montmartre Charm', price: 165 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-one-empty-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: { hotelId: 'b1', name: 'Montmartre Charm', price: 165, supplier: 'Supplier B' },
        }),
      );
    });

    it('returns "No hotels found" when both suppliers return empty', async () => {
      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => [],
        fetchSupplierBHotels: async () => [],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-both-empty-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'empty',
          message: 'No hotels found',
        }),
      );
    });
  });

  describe('Advanced Scenarios', () => {
    it('cancels slow supplier activity (>5s) and proceeds with the faster supplier result', async () => {
      let slowActivityCancelled = false;

      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => {
          const ctx = Context.current();
          await new Promise<void>((resolve) => {
            const heartbeat = setInterval(() => {
              try {
                ctx.heartbeat();
              } catch {
                // ignore
              }
            }, 100);
            const timer = setTimeout(() => {
              clearInterval(heartbeat);
              resolve();
            }, 15_000);
            ctx.cancellationSignal.addEventListener(
              'abort',
              () => {
                slowActivityCancelled = true;
                clearTimeout(timer);
                clearInterval(heartbeat);
                resolve();
              },
              { once: true },
            );
          });
          if (ctx.cancellationSignal.aborted) {
            throw new Error('Cancelled');
          }
          return [{ hotelId: 'a-slow', name: 'Too Slow Hotel', price: 50 }];
        },
        fetchSupplierBHotels: async () => [
          { hotelId: 'b-fast', name: 'Fast Response Hotel', price: 160 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-timeout-slow-${Date.now()}`,
          args: [SAMPLE_REQUEST, { supplierTimeoutMs: 5000 }],
        }),
      );

      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: {
            hotelId: 'b-fast',
            name: 'Fast Response Hotel',
            price: 160,
            supplier: 'Supplier B',
          },
        }),
      );
      expect(slowActivityCancelled).toBe(true);
    });

    it('succeeds when Supplier A fails 2x before succeeding on the 3rd attempt (within retry policy)', async () => {
      let supplierAAttempts = 0;

      const activities: SupplierActivities = {
        fetchSupplierAHotels: async () => {
          supplierAAttempts += 1;
          if (supplierAAttempts <= 2) {
            throw new Error(`Supplier A transient failure #${supplierAAttempts}`);
          }
          return [{ hotelId: 'a-retry', name: 'Resilient Grand Hotel', price: 125 }];
        },
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Champs Palace', price: 200 },
        ],
      };

      const result = await runWithActivities(activities, (taskQueue) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-retry-2x-${Date.now()}`,
          args: [SAMPLE_REQUEST],
        }),
      );

      expect(supplierAAttempts).toBe(3);
      expect(result).toEqual(
        expect.objectContaining({
          kind: 'found',
          hotel: {
            hotelId: 'a-retry',
            name: 'Resilient Grand Hotel',
            price: 125,
            supplier: 'Supplier A',
          },
        }),
      );
    });

    it('stops workflow gracefully when user cancels the request mid-way', async () => {
      let startedCount = 0;
      let cancelledCount = 0;
      let resolveBothStarted: (() => void) | undefined;
      const bothStarted = new Promise<void>((resolve) => {
        resolveBothStarted = resolve;
      });

      const slowActivity = async (): Promise<never> => {
        const ctx = Context.current();
        startedCount += 1;
        if (startedCount === 2) {
          resolveBothStarted?.();
        }
        await new Promise<void>((resolve) => {
          const heartbeat = setInterval(() => {
            try {
              ctx.heartbeat();
            } catch {
              // ignore
            }
          }, 50);
          ctx.cancellationSignal.addEventListener(
            'abort',
            () => {
              cancelledCount += 1;
              clearInterval(heartbeat);
              resolve();
            },
            { once: true },
          );
        });
        throw new Error('Activity cancelled');
      };

      const activities: SupplierActivities = {
        fetchSupplierAHotels: slowActivity,
        fetchSupplierBHotels: slowActivity,
      };

      let caughtError: unknown;
      await runWithActivities(activities, async (taskQueue) => {
        const handle = await testEnv.client.workflow.start(searchHotelsWorkflow, {
          taskQueue,
          workflowId: `wf-user-cancel-${Date.now()}`,
          args: [SAMPLE_REQUEST, { supplierTimeoutMs: 5000 }],
        });

        await bothStarted;
        await handle.cancel();

        try {
          await handle.result();
        } catch (err: unknown) {
          caughtError = err;
        }
      });

      expect(caughtError).toBeInstanceOf(WorkflowFailedError);
      if (caughtError instanceof WorkflowFailedError) {
        expect(caughtError.cause).toBeInstanceOf(CancelledFailure);
      }
      expect(cancelledCount).toBe(2);
    });
  });
});
