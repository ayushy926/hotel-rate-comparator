export interface AppConfig {
  readonly port: number;
  readonly temporalAddress: string;
  readonly temporalNamespace: string;
  readonly taskQueue: string;
  readonly supplierAUrl: string;
  readonly supplierBUrl: string;
  readonly supplierTimeoutMs: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(): AppConfig {
  const port = parsePositiveInt(process.env.PORT, 4000);
  return {
    port,
    temporalAddress: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
    temporalNamespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
    taskQueue: process.env.TEMPORAL_TASK_QUEUE ?? 'hotel-search-queue',
    supplierAUrl: process.env.SUPPLIER_A_URL ?? `http://localhost:${port}/supplierA/hotels`,
    supplierBUrl: process.env.SUPPLIER_B_URL ?? `http://localhost:${port}/supplierB/hotels`,
    supplierTimeoutMs: parsePositiveInt(process.env.SUPPLIER_TIMEOUT_MS, 5000),
  };
}
