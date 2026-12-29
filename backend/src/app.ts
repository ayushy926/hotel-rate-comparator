import cors from 'cors';
import express, { type Express } from 'express';
import { createMockSupplierRouter, type SupplierBehaviorOptions } from './suppliers/mockSupplierRouter';
import type { HotelSearchExecutor } from './temporal/client';
import { createHealthRoutes } from './routes/healthRoutes';
import { createHotelRoutes } from './routes/hotelRoutes';
import { createSupplierRoutes } from './routes/supplierRoutes';
import { errorHandler } from './middleware/errorHandler';

export interface CreateAppOptions {
  readonly executor: HotelSearchExecutor;
  readonly supplierAConfig?: SupplierBehaviorOptions;
  readonly supplierBConfig?: SupplierBehaviorOptions;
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

  app.use(createHealthRoutes());
  app.use('/supplierA', supplierA.router);
  app.use('/supplierB', supplierB.router);
  app.use('/api/suppliers', createSupplierRoutes(supplierA, supplierB));
  app.use('/api', createHotelRoutes(options.executor));
  app.use(errorHandler);

  return { app, supplierA, supplierB };
}
