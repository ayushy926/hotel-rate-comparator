import { Router, type Request, type Response } from 'express';
import type { HotelOffer, SupplierName } from '../types/hotel';
import { logger } from '../utils/logger';

export type SupplierSimulationMode =
  | 'normal'
  | 'delay'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky'
  | 'random';

export interface SupplierBehaviorOptions {
  mode: SupplierSimulationMode;
  delayMs?: number;
  failCount?: number;
  customHotels?: readonly HotelOffer[];
}

const VALID_MODES = new Set<SupplierSimulationMode>([
  'normal',
  'delay',
  'timeout',
  'empty',
  'error',
  'flaky',
  'random',
]);

function isSimulationMode(value: unknown): value is SupplierSimulationMode {
  return typeof value === 'string' && VALID_MODES.has(value as SupplierSimulationMode);
}

const CATALOG_A: Record<string, readonly HotelOffer[]> = {
  paris: [
    { hotelId: 'supA-par-1', name: 'Hotel Lumiere Paris', price: 185 },
    { hotelId: 'supA-par-2', name: 'Grand Seine Boutique', price: 240 },
  ],
  tokyo: [
    { hotelId: 'supA-tok-1', name: 'Shinjuku Sky Inn', price: 145 },
    { hotelId: 'supA-tok-2', name: 'Ginza Zen Hotel', price: 210 },
  ],
  london: [
    { hotelId: 'supA-lon-1', name: 'Thames View Lodge', price: 195 },
    { hotelId: 'supA-lon-2', name: 'Kensington Royal', price: 275 },
  ],
  'new york': [
    { hotelId: 'supA-nyc-1', name: 'Midtown Central Hotel', price: 220 },
    { hotelId: 'supA-nyc-2', name: 'SoHo Loft Suites', price: 295 },
  ],
};

const CATALOG_B: Record<string, readonly HotelOffer[]> = {
  paris: [
    { hotelId: 'supB-par-1', name: 'Champs Elysees Palace', price: 195 },
    { hotelId: 'supB-par-2', name: 'Montmartre Charm Hotel', price: 170 },
  ],
  tokyo: [
    { hotelId: 'supB-tok-1', name: 'Shibuya Crossing Stay', price: 160 },
    { hotelId: 'supB-tok-2', name: 'Asakusa Heritage Inn', price: 135 },
  ],
  london: [
    { hotelId: 'supB-lon-1', name: 'Covent Garden Suites', price: 180 },
    { hotelId: 'supB-lon-2', name: 'Westminster Park Hotel', price: 230 },
  ],
  'new york': [
    { hotelId: 'supB-nyc-1', name: 'Manhattan Skyline Inn', price: 205 },
    { hotelId: 'supB-nyc-2', name: 'Brooklyn Bridge Hotel', price: 190 },
  ],
};

function getHotelsForCity(supplier: SupplierName, cityRaw: string): readonly HotelOffer[] {
  const normalized = cityRaw.trim().toLowerCase();
  const catalog = supplier === 'Supplier A' ? CATALOG_A : CATALOG_B;
  const matched = catalog[normalized];
  if (matched) {
    return matched;
  }

  const displayCity = cityRaw.trim() || 'Metro';
  const slug = normalized.replace(/[^a-z0-9]+/g, '-') || 'metro';
  if (supplier === 'Supplier A') {
    return [
      { hotelId: `supA-${slug}-1`, name: `${displayCity} Grand Plaza`, price: 175 },
      { hotelId: `supA-${slug}-2`, name: `${displayCity} Central Stay`, price: 215 },
    ];
  }
  return [
    { hotelId: `supB-${slug}-1`, name: `${displayCity} Harbor Hotel`, price: 165 },
    { hotelId: `supB-${slug}-2`, name: `${displayCity} Comfort Suites`, price: 198 },
  ];
}

function waitWithAbort(ms: number, req: Request): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve(true);
    }, ms);

    const onClose = (): void => {
      clearTimeout(timer);
      cleanup();
      resolve(false);
    };

    const cleanup = (): void => {
      req.off('close', onClose);
    };

    req.on('close', onClose);
  });
}

function resolveMode(req: Request, defaultConfig: SupplierBehaviorOptions): SupplierSimulationMode {
  const queryMode = req.query.mode;
  if (isSimulationMode(queryMode)) {
    return queryMode;
  }
  if (defaultConfig.mode === 'random') {
    const roll = Math.random();
    if (roll < 0.55) return 'normal';
    if (roll < 0.72) return 'delay';
    if (roll < 0.82) return 'empty';
    if (roll < 0.92) return 'error';
    return 'timeout';
  }
  return defaultConfig.mode;
}

export function createMockSupplierRouter(
  supplier: SupplierName,
  initialConfig: SupplierBehaviorOptions = { mode: 'normal' },
): {
  router: Router;
  getConfig: () => SupplierBehaviorOptions;
  setConfig: (next: SupplierBehaviorOptions) => void;
  resetFlakyCounters: () => void;
} {
  const router = Router();
  let config: SupplierBehaviorOptions = { ...initialConfig };
  const flakyAttempts = new Map<string, number>();

  router.get('/hotels', async (req: Request, res: Response) => {
    const city = typeof req.query.city === 'string' ? req.query.city : '';
    const checkIn = typeof req.query.checkIn === 'string' ? req.query.checkIn : '';
    const checkOut = typeof req.query.checkOut === 'string' ? req.query.checkOut : '';
    const mode = resolveMode(req, config);

    logger.info('mock_supplier_request', { supplier, city, checkIn, checkOut, mode });

    if (mode === 'error') {
      res.status(500).json({ error: `${supplier} encountered an internal server error` });
      return;
    }

    if (mode === 'flaky') {
      const failCountRaw = typeof req.query.failCount === 'string'
        ? Number.parseInt(req.query.failCount, 10)
        : (config.failCount ?? 2);
      const failCount = Number.isFinite(failCountRaw) && failCountRaw >= 0 ? failCountRaw : 2;
      const key = `${city}:${checkIn}:${checkOut}`;
      const attempt = (flakyAttempts.get(key) ?? 0) + 1;
      flakyAttempts.set(key, attempt);

      if (attempt <= failCount) {
        res.status(503).json({
          error: `${supplier} transient failure (attempt ${attempt}/${failCount})`,
        });
        return;
      }
    }

    if (mode === 'timeout') {
      const timeoutMs = config.delayMs ?? 7000;
      const completed = await waitWithAbort(timeoutMs, req);
      if (!completed || res.writableEnded) {
        return;
      }
    } else if (mode === 'delay') {
      const queryDelay = typeof req.query.delayMs === 'string'
        ? Number.parseInt(req.query.delayMs, 10)
        : undefined;
      const delayMs =
        queryDelay !== undefined && Number.isFinite(queryDelay) && queryDelay >= 0
          ? queryDelay
          : (config.delayMs ?? 1200);
      const completed = await waitWithAbort(delayMs, req);
      if (!completed || res.writableEnded) {
        return;
      }
    } else if (mode === 'normal' && config.delayMs && config.delayMs > 0) {
      const completed = await waitWithAbort(config.delayMs, req);
      if (!completed || res.writableEnded) {
        return;
      }
    }

    if (mode === 'empty') {
      res.json([]);
      return;
    }

    const hotels = config.customHotels ?? getHotelsForCity(supplier, city);
    res.json(hotels);
  });

  return {
    router,
    getConfig() {
      return { ...config };
    },
    setConfig(next: SupplierBehaviorOptions) {
      config = { ...next };
    },
    resetFlakyCounters() {
      flakyAttempts.clear();
    },
  };
}
