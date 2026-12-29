import { z } from 'zod';

export type SupplierName = 'Supplier A' | 'Supplier B';

export const HotelOfferSchema = z.object({
  hotelId: z.string().min(1),
  name: z.string().min(1),
  price: z.number().nonnegative(),
});

export type HotelOffer = z.infer<typeof HotelOfferSchema>;

export const HotelListSchema = z.array(HotelOfferSchema);

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const SearchHotelsRequestSchema = z
  .object({
    city: z.string().trim().min(1, 'City is required'),
    checkIn: z.string().regex(ISO_DATE_REGEX, 'Check-in date must be YYYY-MM-DD'),
    checkOut: z.string().regex(ISO_DATE_REGEX, 'Check-out date must be YYYY-MM-DD'),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: 'Check-out date must be after check-in date',
    path: ['checkOut'],
  });

export type SearchHotelsRequest = z.infer<typeof SearchHotelsRequestSchema>;

export type SupplierOutcome =
  | { readonly kind: 'ok'; readonly supplier: SupplierName; readonly hotels: readonly HotelOffer[] }
  | { readonly kind: 'error'; readonly supplier: SupplierName; readonly message: string }
  | { readonly kind: 'timeout'; readonly supplier: SupplierName; readonly message: string };

export interface BestHotelRate {
  readonly hotelId: string;
  readonly name: string;
  readonly price: number;
  readonly supplier: SupplierName;
}

export type SupplierSummary =
  | { readonly supplier: SupplierName; readonly status: 'ok'; readonly lowestPrice: number; readonly count: number }
  | { readonly supplier: SupplierName; readonly status: 'empty' }
  | { readonly supplier: SupplierName; readonly status: 'timeout'; readonly message: string }
  | { readonly supplier: SupplierName; readonly status: 'error'; readonly message: string };

export type SearchHotelsResult =
  | {
      readonly kind: 'found';
      readonly hotel: BestHotelRate;
      readonly supplierSummaries?: readonly SupplierSummary[];
    }
  | {
      readonly kind: 'empty';
      readonly message: 'No hotels found';
      readonly supplierSummaries?: readonly SupplierSummary[];
    };

export const SupplierModeSchema = z.enum([
  'normal',
  'delay',
  'timeout',
  'empty',
  'error',
  'flaky',
  'random',
]);

export const UpdateSupplierConfigSchema = z.object({
  supplierA: SupplierModeSchema.optional(),
  supplierB: SupplierModeSchema.optional(),
});

export type SelectRateOutcome =
  | SearchHotelsResult
  | {
      readonly kind: 'all_failed';
      readonly errors: readonly { readonly supplier: SupplierName; readonly message: string }[];
    };
