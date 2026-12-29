import { Router } from 'express';
import { createSupplierController, type MockSupplier } from '../controllers/supplierController';

export function createSupplierRoutes(supplierA: MockSupplier, supplierB: MockSupplier) {
  const router = Router();
  const controller = createSupplierController(supplierA, supplierB);
  router.get('/config', controller.getConfig);
  router.post('/config', controller.updateConfig);
  return router;
}
