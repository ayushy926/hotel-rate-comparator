import {
  ActivityCancellationType,
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  proxyActivities,
  sleep,
} from '@temporalio/workflow';
import { selectBestHotelRate, summarizeSupplierOutcomes } from '../domain/rateComparator';
import type {
  HotelOffer,
  SearchHotelsRequest,
  SearchHotelsResult,
  SupplierName,
  SupplierOutcome,
} from '../types/hotel';
import type { SupplierActivities } from './activities';

export interface SearchHotelsWorkflowOptions {
  readonly supplierTimeoutMs?: number;
}

const DEFAULT_SUPPLIER_TIMEOUT_MS = 5000;

const { fetchSupplierAHotels, fetchSupplierBHotels } = proxyActivities<SupplierActivities>({
  startToCloseTimeout: '10 seconds',
  heartbeatTimeout: '2 seconds',
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  retry: {
    initialInterval: '200ms',
    backoffCoefficient: 2,
    maximumInterval: '1 second',
    maximumAttempts: 3,
  },
});

async function callSupplierWithTimeout(
  supplier: SupplierName,
  invoke: () => Promise<HotelOffer[]>,
  timeoutMs: number,
): Promise<SupplierOutcome> {
  const activityScope = new CancellationScope();
  const timerScope = new CancellationScope();
  let timedOut = false;

  const activityPromise = activityScope.run(invoke);
  const timerPromise = timerScope.run(async () => {
    await sleep(timeoutMs);
    timedOut = true;
    activityScope.cancel();
  });

  // Suppress unhandled rejection when timerScope is cancelled early
  timerPromise.catch(() => undefined);

  try {
    const hotels = await activityPromise;
    timerScope.cancel();
    return { kind: 'ok', supplier, hotels };
  } catch (err: unknown) {
    timerScope.cancel();
    if (isCancellation(err)) {
      if (timedOut && !CancellationScope.current().consideredCancelled) {
        return {
          kind: 'timeout',
          supplier,
          message: `${supplier} timed out after ${timeoutMs}ms`,
        };
      }
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'error', supplier, message };
  }
}

export async function searchHotelsWorkflow(
  input: SearchHotelsRequest,
  options?: SearchHotelsWorkflowOptions,
): Promise<SearchHotelsResult> {
  const timeoutMs = options?.supplierTimeoutMs ?? DEFAULT_SUPPLIER_TIMEOUT_MS;

  const [outcomeA, outcomeB] = await Promise.all([
    callSupplierWithTimeout('Supplier A', () => fetchSupplierAHotels(input), timeoutMs),
    callSupplierWithTimeout('Supplier B', () => fetchSupplierBHotels(input), timeoutMs),
  ]);

  const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [outcomeA, outcomeB];
  const selected = selectBestHotelRate(outcomes);
  const supplierSummaries = summarizeSupplierOutcomes(outcomes);

  switch (selected.kind) {
    case 'found':
    case 'empty':
      return { ...selected, supplierSummaries };
    case 'all_failed': {
      const detail = selected.errors.map((e) => `${e.supplier}: ${e.message}`).join('; ');
      throw ApplicationFailure.nonRetryable(
        `Both hotel suppliers failed (${detail})`,
        'ALL_SUPPLIERS_FAILED',
        selected.errors,
      );
    }
    default: {
      const _exhaustive: never = selected;
      return _exhaustive;
    }
  }
}
