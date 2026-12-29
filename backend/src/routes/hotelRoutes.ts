import { Router } from 'express';
import { createHotelController } from '../controllers/hotelController';
import type { HotelSearchExecutor } from '../temporal/client';

export function createHotelRoutes(executor: HotelSearchExecutor) {
  const router = Router();
  router.post('/search-hotels', createHotelController(executor));
  return router;
}
