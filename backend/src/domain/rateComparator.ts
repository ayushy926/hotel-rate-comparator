import type {
  BestHotelRate,
  SelectRateOutcome,
  SupplierName,
  SupplierOutcome,
  SupplierSummary,
} from '../types/hotel';

const SUPPLIER_PRIORITY: Record<SupplierName, number> = {
  'Supplier A': 0,
  'Supplier B': 1,
};

function compareBestRates(a: BestHotelRate, b: BestHotelRate): number {
  if (a.price !== b.price) {
    return a.price - b.price;
  }
  const supplierDiff = SUPPLIER_PRIORITY[a.supplier] - SUPPLIER_PRIORITY[b.supplier];
  if (supplierDiff !== 0) {
    return supplierDiff;
  }
  return a.hotelId.localeCompare(b.hotelId);
}

/**
 * Selects the cheapest hotel rate deterministically across supplier outcomes.
 * Tie-breaker order: lowest price -> Supplier A over Supplier B -> hotelId lexicographical.
 */
export function selectBestHotelRate(
  outcomes: readonly [SupplierOutcome, SupplierOutcome],
): SelectRateOutcome {
  const failures: { readonly supplier: SupplierName; readonly message: string }[] = [];
  const candidates: BestHotelRate[] = [];

  for (const outcome of outcomes) {
    switch (outcome.kind) {
      case 'ok': {
        for (const hotel of outcome.hotels) {
          candidates.push({
            hotelId: hotel.hotelId,
            name: hotel.name,
            price: hotel.price,
            supplier: outcome.supplier,
          });
        }
        break;
      }
      case 'error':
      case 'timeout': {
        failures.push({ supplier: outcome.supplier, message: outcome.message });
        break;
      }
      default: {
        const _exhaustive: never = outcome;
        return _exhaustive;
      }
    }
  }

  if (failures.length === outcomes.length) {
    return { kind: 'all_failed', errors: failures };
  }

  if (candidates.length === 0) {
    return { kind: 'empty', message: 'No hotels found' };
  }

  let best = candidates[0];
  if (!best) {
    return { kind: 'empty', message: 'No hotels found' };
  }

  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (candidate && compareBestRates(candidate, best) < 0) {
      best = candidate;
    }
  }

  return { kind: 'found', hotel: best };
}

export function summarizeSupplierOutcomes(
  outcomes: readonly [SupplierOutcome, SupplierOutcome],
): readonly SupplierSummary[] {
  return outcomes.map((outcome): SupplierSummary => {
    switch (outcome.kind) {
      case 'ok': {
        const first = outcome.hotels[0];
        if (!first) {
          return { supplier: outcome.supplier, status: 'empty' };
        }
        let lowestPrice = first.price;
        for (let i = 1; i < outcome.hotels.length; i += 1) {
          const item = outcome.hotels[i];
          if (item && item.price < lowestPrice) {
            lowestPrice = item.price;
          }
        }
        return {
          supplier: outcome.supplier,
          status: 'ok',
          lowestPrice,
          count: outcome.hotels.length,
        };
      }
      case 'timeout':
        return { supplier: outcome.supplier, status: 'timeout', message: outcome.message };
      case 'error':
        return { supplier: outcome.supplier, status: 'error', message: outcome.message };
      default: {
        const _exhaustive: never = outcome;
        return _exhaustive;
      }
    }
  });
}
