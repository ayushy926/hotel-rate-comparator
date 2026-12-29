import { selectBestHotelRate } from '../domain/rateComparator';
import type { SupplierOutcome } from '../types/hotel';

describe('selectBestHotelRate (Unit Tests)', () => {
  it('returns Supplier A result when Supplier A is cheaper', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      {
        kind: 'ok',
        supplier: 'Supplier A',
        hotels: [
          { hotelId: 'a1', name: 'Hotel Alpha', price: 120 },
          { hotelId: 'a2', name: 'Hotel Alpha Deluxe', price: 180 },
        ],
      },
      {
        kind: 'ok',
        supplier: 'Supplier B',
        hotels: [{ hotelId: 'b1', name: 'Hotel Beta', price: 150 }],
      },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'a1', name: 'Hotel Alpha', price: 120, supplier: 'Supplier A' },
    });
  });

  it('returns Supplier B result when Supplier B is cheaper', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      {
        kind: 'ok',
        supplier: 'Supplier A',
        hotels: [{ hotelId: 'a1', name: 'Hotel Alpha', price: 210 }],
      },
      {
        kind: 'ok',
        supplier: 'Supplier B',
        hotels: [
          { hotelId: 'b1', name: 'Hotel Beta', price: 195 },
          { hotelId: 'b2', name: 'Hotel Beta Budget', price: 140 },
        ],
      },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'b2', name: 'Hotel Beta Budget', price: 140, supplier: 'Supplier B' },
    });
  });

  it('picks Supplier A deterministically when both suppliers return the same rate', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      {
        kind: 'ok',
        supplier: 'Supplier A',
        hotels: [{ hotelId: 'a1', name: 'Hotel Alpha', price: 160 }],
      },
      {
        kind: 'ok',
        supplier: 'Supplier B',
        hotels: [{ hotelId: 'b1', name: 'Hotel Beta', price: 160 }],
      },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'a1', name: 'Hotel Alpha', price: 160, supplier: 'Supplier A' },
    });
  });

  it('returns Supplier B result when Supplier A fails and Supplier B succeeds', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      { kind: 'error', supplier: 'Supplier A', message: 'HTTP 500' },
      {
        kind: 'ok',
        supplier: 'Supplier B',
        hotels: [{ hotelId: 'b1', name: 'Hotel Beta', price: 175 }],
      },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'b1', name: 'Hotel Beta', price: 175, supplier: 'Supplier B' },
    });
  });

  it('returns all_failed when both suppliers fail', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      { kind: 'error', supplier: 'Supplier A', message: 'HTTP 500' },
      { kind: 'timeout', supplier: 'Supplier B', message: 'Timed out' },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'all_failed',
      errors: [
        { supplier: 'Supplier A', message: 'HTTP 500' },
        { supplier: 'Supplier B', message: 'Timed out' },
      ],
    });
  });

  it('uses available result when Supplier A returns empty and Supplier B has hotels', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      { kind: 'ok', supplier: 'Supplier A', hotels: [] },
      {
        kind: 'ok',
        supplier: 'Supplier B',
        hotels: [{ hotelId: 'b1', name: 'Hotel Beta', price: 190 }],
      },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'b1', name: 'Hotel Beta', price: 190, supplier: 'Supplier B' },
    });
  });

  it('uses available result when Supplier B returns empty and Supplier A has hotels', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      {
        kind: 'ok',
        supplier: 'Supplier A',
        hotels: [{ hotelId: 'a1', name: 'Hotel Alpha', price: 155 }],
      },
      { kind: 'ok', supplier: 'Supplier B', hotels: [] },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'found',
      hotel: { hotelId: 'a1', name: 'Hotel Alpha', price: 155, supplier: 'Supplier A' },
    });
  });

  it('returns No hotels found when both suppliers return empty', () => {
    const outcomes: readonly [SupplierOutcome, SupplierOutcome] = [
      { kind: 'ok', supplier: 'Supplier A', hotels: [] },
      { kind: 'ok', supplier: 'Supplier B', hotels: [] },
    ];

    expect(selectBestHotelRate(outcomes)).toEqual({
      kind: 'empty',
      message: 'No hotels found',
    });
  });
});
