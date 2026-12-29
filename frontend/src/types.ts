export type SupplierName = 'Supplier A' | 'Supplier B';

export type SupplierSimulationMode =
  | 'normal'
  | 'delay'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky'
  | 'random';

export interface SupplierModes {
  readonly supplierA: SupplierSimulationMode;
  readonly supplierB: SupplierSimulationMode;
}

export interface SearchHotelsPayload {
  readonly city: string;
  readonly checkIn: string;
  readonly checkOut: string;
}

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

export interface SearchMeta {
  readonly workflowId?: string;
  readonly durationMs?: number;
  readonly supplierSummaries: readonly SupplierSummary[];
}

export type SearchApiResult =
  | ({ readonly kind: 'found'; readonly hotel: BestHotelRate } & SearchMeta)
  | ({ readonly kind: 'empty'; readonly message: string } & SearchMeta);

export type SearchUiState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | ({ readonly kind: 'found'; readonly hotel: BestHotelRate } & SearchMeta)
  | ({ readonly kind: 'empty'; readonly message: string } & SearchMeta)
  | { readonly kind: 'cancelled'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };
