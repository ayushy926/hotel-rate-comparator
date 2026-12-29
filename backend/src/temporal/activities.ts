import { Context } from '@temporalio/activity';
import { HotelListSchema, type HotelOffer, type SearchHotelsRequest, type SupplierName } from '../types/hotel';
import { logger } from '../utils/logger';

export interface SupplierActivityConfig {
  readonly supplierAUrl: string;
  readonly supplierBUrl: string;
}

export interface SupplierActivities {
  fetchSupplierAHotels(input: SearchHotelsRequest): Promise<HotelOffer[]>;
  fetchSupplierBHotels(input: SearchHotelsRequest): Promise<HotelOffer[]>;
}

async function fetchFromSupplier(
  supplier: SupplierName,
  baseUrl: string,
  input: SearchHotelsRequest,
): Promise<HotelOffer[]> {
  const ctx = Context.current();
  const url = new URL(baseUrl);
  url.searchParams.set('city', input.city);
  url.searchParams.set('checkIn', input.checkIn);
  url.searchParams.set('checkOut', input.checkOut);

  const heartbeatInterval = setInterval(() => {
    try {
      ctx.heartbeat({ supplier, city: input.city });
    } catch {
      // Heartbeat may throw if activity is already completed/cancelled
    }
  }, 500);

  logger.info('activity_fetch_supplier_start', {
    supplier,
    city: input.city,
    attempt: ctx.info.attempt,
  });

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: ctx.cancellationSignal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `${supplier} responded with HTTP ${response.status}${errorText ? `: ${errorText}` : ''}`,
      );
    }

    const rawBody: unknown = await response.json();
    const parsed = HotelListSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new Error(`${supplier} returned invalid hotel payload: ${parsed.error.message}`);
    }

    logger.info('activity_fetch_supplier_success', {
      supplier,
      count: parsed.data.length,
      attempt: ctx.info.attempt,
    });

    return parsed.data;
  } finally {
    clearInterval(heartbeatInterval);
  }
}

export function createSupplierActivities(config: SupplierActivityConfig): SupplierActivities {
  return {
    async fetchSupplierAHotels(input: SearchHotelsRequest): Promise<HotelOffer[]> {
      return fetchFromSupplier('Supplier A', config.supplierAUrl, input);
    },
    async fetchSupplierBHotels(input: SearchHotelsRequest): Promise<HotelOffer[]> {
      return fetchFromSupplier('Supplier B', config.supplierBUrl, input);
    },
  };
}
