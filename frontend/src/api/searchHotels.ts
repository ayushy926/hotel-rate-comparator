import type {
  BestHotelRate,
  SearchApiResult,
  SearchHotelsPayload,
  SupplierModes,
  SupplierName,
  SupplierSimulationMode,
  SupplierSummary,
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

const VALID_MODES = new Set<SupplierSimulationMode>([
  'normal',
  'delay',
  'timeout',
  'empty',
  'error',
  'flaky',
  'random',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSupplierName(value: unknown): value is SupplierName {
  return value === 'Supplier A' || value === 'Supplier B';
}

export function isSimulationMode(value: unknown): value is SupplierSimulationMode {
  return typeof value === 'string' && VALID_MODES.has(value as SupplierSimulationMode);
}

function isBestHotelRate(value: unknown): value is BestHotelRate {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.hotelId === 'string' &&
    typeof value.name === 'string' &&
    typeof value.price === 'number' &&
    isSupplierName(value.supplier)
  );
}

function parseSupplierSummaries(raw: unknown): readonly SupplierSummary[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const summaries: SupplierSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !isSupplierName(item.supplier)) {
      continue;
    }
    if (
      item.status === 'ok' &&
      typeof item.lowestPrice === 'number' &&
      typeof item.count === 'number'
    ) {
      summaries.push({
        supplier: item.supplier,
        status: 'ok',
        lowestPrice: item.lowestPrice,
        count: item.count,
      });
    } else if (item.status === 'empty') {
      summaries.push({ supplier: item.supplier, status: 'empty' });
    } else if (item.status === 'timeout' && typeof item.message === 'string') {
      summaries.push({ supplier: item.supplier, status: 'timeout', message: item.message });
    } else if (item.status === 'error' && typeof item.message === 'string') {
      summaries.push({ supplier: item.supplier, status: 'error', message: item.message });
    }
  }
  return summaries;
}

export async function searchHotels(
  payload: SearchHotelsPayload,
  signal?: AbortSignal,
): Promise<SearchApiResult> {
  const response = await fetch(`${API_BASE_URL}/api/search-hotels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMessage =
      isRecord(data) && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  if (!isRecord(data)) {
    throw new Error('Unexpected response from server');
  }

  const workflowId = typeof data.workflowId === 'string' ? data.workflowId : undefined;
  const durationMs = typeof data.durationMs === 'number' ? data.durationMs : undefined;
  const supplierSummaries = parseSupplierSummaries(data.supplierSummaries);

  if (data.found === false) {
    return {
      kind: 'empty',
      message: typeof data.message === 'string' ? data.message : 'No hotels found',
      workflowId,
      durationMs,
      supplierSummaries,
    };
  }

  if (data.found === true && isBestHotelRate(data.hotel)) {
    return {
      kind: 'found',
      hotel: data.hotel,
      workflowId,
      durationMs,
      supplierSummaries,
    };
  }

  throw new Error('Invalid hotel response received from server');
}

export async function updateSupplierModes(
  modes: Partial<SupplierModes>,
): Promise<SupplierModes> {
  const response = await fetch(`${API_BASE_URL}/api/suppliers/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(modes),
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !isRecord(data)) {
    throw new Error('Failed to update supplier simulation config');
  }

  return {
    supplierA: isSimulationMode(data.supplierA) ? data.supplierA : 'normal',
    supplierB: isSimulationMode(data.supplierB) ? data.supplierB : 'normal',
  };
}
