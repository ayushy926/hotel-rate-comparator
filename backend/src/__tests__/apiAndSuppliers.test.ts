import request from 'supertest';
import { createApp } from '../app';
import { RequestCancelledError, type HotelSearchExecutor } from '../temporal/client';
import type { SearchHotelsRequest, SearchHotelsResult } from '../types/hotel';

function createStubExecutor(
  handler: (input: SearchHotelsRequest) => Promise<SearchHotelsResult>,
): HotelSearchExecutor {
  return {
    searchHotels: async (input) => ({
      result: await handler(input),
      workflowId: 'hotel-search-test-1',
      durationMs: 42,
    }),
    close: async () => undefined,
  };
}

describe('Mock Supplier APIs & Backend /api/search-hotels', () => {
  describe('Mock Supplier Endpoints (/supplierA/hotels and /supplierB/hotels)', () => {
    it('returns hotel lists with hotelId, name, and price', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({ kind: 'empty', message: 'No hotels found' })),
      });

      const resA = await request(app).get('/supplierA/hotels?city=Paris');
      expect(resA.status).toBe(200);
      expect(Array.isArray(resA.body)).toBe(true);
      expect(resA.body.length).toBeGreaterThan(0);
      expect(resA.body[0]).toEqual(
        expect.objectContaining({
          hotelId: expect.any(String),
          name: expect.any(String),
          price: expect.any(Number),
        }),
      );

      const resB = await request(app).get('/supplierB/hotels?city=Paris');
      expect(resB.status).toBe(200);
      expect(Array.isArray(resB.body)).toBe(true);
      expect(resB.body.length).toBeGreaterThan(0);
    });

    it('simulates empty responses, server errors, delays, and flaky retries', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({ kind: 'empty', message: 'No hotels found' })),
      });

      const emptyRes = await request(app).get('/supplierA/hotels?city=Paris&mode=empty');
      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body).toEqual([]);

      const errorRes = await request(app).get('/supplierB/hotels?city=Paris&mode=error');
      expect(errorRes.status).toBe(500);
      expect(errorRes.body).toHaveProperty('error');

      const start = Date.now();
      const delayRes = await request(app).get('/supplierA/hotels?city=Paris&mode=delay&delayMs=120');
      const elapsed = Date.now() - start;
      expect(delayRes.status).toBe(200);
      expect(elapsed).toBeGreaterThanOrEqual(100);

      // Flaky mode: fails twice then succeeds on 3rd attempt
      const flakyUrl = '/supplierA/hotels?city=Tokyo&checkIn=2026-07-01&checkOut=2026-07-03&mode=flaky&failCount=2';
      const attempt1 = await request(app).get(flakyUrl);
      const attempt2 = await request(app).get(flakyUrl);
      const attempt3 = await request(app).get(flakyUrl);
      expect(attempt1.status).toBe(503);
      expect(attempt2.status).toBe(503);
      expect(attempt3.status).toBe(200);
      expect(attempt3.body.length).toBeGreaterThan(0);
    });
  });

  describe('POST /api/search-hotels', () => {
    it('validates required fields and date ordering', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({ kind: 'empty', message: 'No hotels found' })),
      });

      const missingCity = await request(app).post('/api/search-hotels').send({
        city: '   ',
        checkIn: '2026-06-01',
        checkOut: '2026-06-05',
      });
      expect(missingCity.status).toBe(400);

      const invalidDates = await request(app).post('/api/search-hotels').send({
        city: 'Paris',
        checkIn: '2026-06-05',
        checkOut: '2026-06-01',
      });
      expect(invalidDates.status).toBe(400);
      expect(invalidDates.body.error).toMatch(/after check-in/i);
    });

    it('returns the cheapest hotel on success', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({
          kind: 'found',
          hotel: {
            hotelId: 'supB-par-2',
            name: 'Montmartre Charm Hotel',
            price: 170,
            supplier: 'Supplier B',
          },
        })),
      });

      const res = await request(app).post('/api/search-hotels').send({
        city: 'Paris',
        checkIn: '2026-06-01',
        checkOut: '2026-06-05',
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual(
        expect.objectContaining({
          found: true,
          workflowId: 'hotel-search-test-1',
          durationMs: 42,
          hotel: {
            hotelId: 'supB-par-2',
            name: 'Montmartre Charm Hotel',
            price: 170,
            supplier: 'Supplier B',
          },
        }),
      );
    });

    it('returns found: false with "No hotels found" when both suppliers return empty', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({
          kind: 'empty',
          message: 'No hotels found',
        })),
      });

      const res = await request(app).post('/api/search-hotels').send({
        city: 'Atlantis',
        checkIn: '2026-06-01',
        checkOut: '2026-06-05',
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual(
        expect.objectContaining({
          found: false,
          message: 'No hotels found',
          workflowId: 'hotel-search-test-1',
          durationMs: 42,
        }),
      );
    });

    it('returns 502 with error message when workflow fails', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => {
          throw new Error('Both hotel suppliers failed');
        }),
      });

      const res = await request(app).post('/api/search-hotels').send({
        city: 'Paris',
        checkIn: '2026-06-01',
        checkOut: '2026-06-05',
      });

      expect(res.status).toBe(502);
      expect(res.body).toEqual({ error: 'Both hotel suppliers failed' });
    });

    it('returns 499 when request is cancelled', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => {
          throw new RequestCancelledError('Hotel search was cancelled');
        }),
      });

      const res = await request(app).post('/api/search-hotels').send({
        city: 'Paris',
        checkIn: '2026-06-01',
        checkOut: '2026-06-05',
      });

      expect(res.status).toBe(499);
    });

    it('gets and updates live mock supplier simulation modes via /api/suppliers/config', async () => {
      const { app } = createApp({
        executor: createStubExecutor(async () => ({ kind: 'empty', message: 'No hotels found' })),
      });

      const initial = await request(app).get('/api/suppliers/config');
      expect(initial.status).toBe(200);
      expect(initial.body).toEqual({ supplierA: 'normal', supplierB: 'normal' });

      const updated = await request(app).post('/api/suppliers/config').send({
        supplierA: 'error',
        supplierB: 'empty',
      });
      expect(updated.status).toBe(200);
      expect(updated.body).toEqual({ supplierA: 'error', supplierB: 'empty' });

      const supARes = await request(app).get('/supplierA/hotels?city=Paris');
      expect(supARes.status).toBe(500);
      const supBRes = await request(app).get('/supplierB/hotels?city=Paris');
      expect(supBRes.status).toBe(200);
      expect(supBRes.body).toEqual([]);
    });
  });
});
