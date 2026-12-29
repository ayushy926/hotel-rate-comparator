import { useEffect, useRef, useState, type FormEvent } from 'react';
import { isSimulationMode, searchHotels, updateSupplierModes } from './api/searchHotels';
import type {
  SearchUiState,
  SupplierModes,
  SupplierName,
  SupplierSimulationMode,
  SupplierSummary,
} from './types';

const TEMPORAL_UI_BASE_URL =
  (import.meta.env.VITE_TEMPORAL_UI_URL as string | undefined) ?? 'http://localhost:8233';

const SIMULATION_MODE_OPTIONS: ReadonlyArray<{
  readonly value: SupplierSimulationMode;
  readonly label: string;
}> = [
  { value: 'normal', label: 'Normal' },
  { value: 'delay', label: 'Delay (1.5s)' },
  { value: 'timeout', label: 'Timeout (>5s)' },
  { value: 'flaky', label: 'Flaky (Fail 2x → OK)' },
  { value: 'empty', label: 'Empty ([])' },
  { value: 'error', label: 'Server Error (500)' },
];

function formatDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultDates(): { checkIn: string; checkOut: string } {
  const today = new Date();
  const checkInDate = new Date(today);
  checkInDate.setDate(today.getDate() + 1);
  const checkOutDate = new Date(today);
  checkOutDate.setDate(today.getDate() + 4);
  return {
    checkIn: formatDateInput(checkInDate),
    checkOut: formatDateInput(checkOutDate),
  };
}

function calculateNights(checkIn: string, checkOut: string): number | null {
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    return null;
  }
  const ms = Date.parse(checkOut) - Date.parse(checkIn);
  const nights = Math.round(ms / (1000 * 60 * 60 * 24));
  return Number.isFinite(nights) && nights > 0 ? nights : null;
}

function SupplierPill({
  summary,
  winner,
}: {
  readonly summary: SupplierSummary;
  readonly winner?: SupplierName;
}) {
  const isWinner = winner === summary.supplier && summary.status === 'ok';
  let statusText: string;
  let toneClass: string;

  switch (summary.status) {
    case 'ok':
      statusText = `$${summary.lowestPrice.toFixed(0)} (${summary.count} found)`;
      toneClass = isWinner ? 'pill-winner' : 'pill-ok';
      break;
    case 'empty':
      statusText = 'No hotels';
      toneClass = 'pill-neutral';
      break;
    case 'timeout':
      statusText = 'Timed out (>5s)';
      toneClass = 'pill-warn';
      break;
    case 'error':
      statusText = 'Failed';
      toneClass = 'pill-error';
      break;
  }

  return (
    <span className={`supplier-pill ${toneClass}`}>
      <strong>{summary.supplier}:</strong> {statusText}
    </span>
  );
}

export function App() {
  const defaults = getDefaultDates();
  const [city, setCity] = useState('Paris');
  const [checkIn, setCheckIn] = useState(defaults.checkIn);
  const [checkOut, setCheckOut] = useState(defaults.checkOut);
  const [state, setState] = useState<SearchUiState>({ kind: 'idle' });
  const [supplierModes, setSupplierModes] = useState<SupplierModes>({
    supplierA: 'normal',
    supplierB: 'normal',
  });
  const [configError, setConfigError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleModeChange = async (next: Partial<SupplierModes>) => {
    setConfigError(null);
    const optimistic: SupplierModes = { ...supplierModes, ...next };
    setSupplierModes(optimistic);
    try {
      const confirmed = await updateSupplierModes(next);
      setSupplierModes(confirmed);
    } catch {
      setConfigError('Could not update supplier simulation settings.');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedCity = city.trim();
    if (!trimmedCity) {
      setState({ kind: 'error', message: 'Please enter a city name.' });
      return;
    }
    if (!checkIn || !checkOut) {
      setState({ kind: 'error', message: 'Please select both check-in and check-out dates.' });
      return;
    }
    if (checkOut <= checkIn) {
      setState({ kind: 'error', message: 'Check-out date must be after check-in date.' });
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setState({ kind: 'loading' });

    try {
      const result = await searchHotels(
        { city: trimmedCity, checkIn, checkOut },
        controller.signal,
      );

      if (result.kind === 'found') {
        setState({
          kind: 'found',
          hotel: result.hotel,
          workflowId: result.workflowId,
          durationMs: result.durationMs,
          supplierSummaries: result.supplierSummaries,
        });
      } else {
        setState({
          kind: 'empty',
          message: result.message,
          workflowId: result.workflowId,
          durationMs: result.durationMs,
          supplierSummaries: result.supplierSummaries,
        });
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setState({ kind: 'cancelled', message: 'Search was cancelled.' });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to search hotels right now.';
      setState({ kind: 'error', message });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
  };

  const isLoading = state.kind === 'loading';
  const nights = calculateNights(checkIn, checkOut);
  const hasCustomModes =
    supplierModes.supplierA !== 'normal' || supplierModes.supplierB !== 'normal';

  return (
    <main className="page">
      <section className="card">
        <header className="header">
          <h1>Hotel Rate Comparator</h1>
          <p className="subtitle">
            Compares live rates from Supplier A and Supplier B via Temporal workflows.
          </p>
        </header>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="city">City</label>
            <input
              id="city"
              name="city"
              type="text"
              placeholder="e.g. Paris, Tokyo, London"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={isLoading}
              required
            />
          </div>

          <div className="date-row">
            <div className="field">
              <label htmlFor="checkIn">Check-in Date</label>
              <input
                id="checkIn"
                name="checkIn"
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="checkOut">Check-out Date</label>
              <input
                id="checkOut"
                name="checkOut"
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>
          </div>

          {nights !== null && (
            <p className="nights-hint">
              {nights} {nights === 1 ? 'night' : 'nights'} stay
            </p>
          )}

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? 'Searching...' : 'Find Best Rate'}
            </button>
            {isLoading && (
              <button type="button" className="btn-secondary" onClick={handleCancel}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <section className="status-area" aria-live="polite">
          {state.kind === 'loading' && (
            <div className="banner banner-info" role="status">
              <span className="spinner" aria-hidden="true" />
              <span>Comparing rates across suppliers...</span>
            </div>
          )}

          {state.kind === 'found' && (
            <div className="result-card" data-testid="hotel-result">
              <div className="result-header">
                <span className="result-badge">Best Rate Found</span>
                {state.durationMs !== undefined && (
                  <span className="meta-timing">{state.durationMs} ms</span>
                )}
              </div>
              <h2 className="hotel-name">{state.hotel.name}</h2>
              <dl className="result-grid">
                <div>
                  <dt>Price</dt>
                  <dd className="price">${state.hotel.price.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>Supplier</dt>
                  <dd>{state.hotel.supplier}</dd>
                </div>
              </dl>

              {state.supplierSummaries.length > 0 && (
                <div className="supplier-pills">
                  {state.supplierSummaries.map((summary) => (
                    <SupplierPill
                      key={summary.supplier}
                      summary={summary}
                      winner={state.hotel.supplier}
                    />
                  ))}
                </div>
              )}

              {state.workflowId && (
                <div className="workflow-meta">
                  <span>Workflow:</span>{' '}
                  <a
                    href={`${TEMPORAL_UI_BASE_URL}/namespaces/default/workflows/${state.workflowId}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {state.workflowId}
                  </a>
                </div>
              )}
            </div>
          )}

          {state.kind === 'empty' && (
            <div className="banner banner-neutral" role="status">
              <div>
                <div>{state.message}</div>
                {state.workflowId && (
                  <div className="workflow-meta">
                    <span>Workflow:</span>{' '}
                    <a
                      href={`${TEMPORAL_UI_BASE_URL}/namespaces/default/workflows/${state.workflowId}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {state.workflowId}
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {state.kind === 'cancelled' && (
            <div className="banner banner-neutral" role="status">
              {state.message}
            </div>
          )}

          {state.kind === 'error' && (
            <div className="banner banner-error" role="alert">
              <strong>Search failed:</strong> {state.message}
            </div>
          )}
        </section>

        <details className="chaos-panel">
          <summary>
            <span>Demo / Supplier Simulation Controls</span>
            {hasCustomModes && <span className="chaos-active-dot">Active</span>}
          </summary>
          <div className="chaos-body">
            <div className="chaos-grid">
              <div className="field">
                <label htmlFor="supplierAMode">Supplier A Behavior</label>
                <select
                  id="supplierAMode"
                  value={supplierModes.supplierA}
                  onChange={(e) => {
                    if (isSimulationMode(e.target.value)) {
                      void handleModeChange({ supplierA: e.target.value });
                    }
                  }}
                  disabled={isLoading}
                >
                  {SIMULATION_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="supplierBMode">Supplier B Behavior</label>
                <select
                  id="supplierBMode"
                  value={supplierModes.supplierB}
                  onChange={(e) => {
                    if (isSimulationMode(e.target.value)) {
                      void handleModeChange({ supplierB: e.target.value });
                    }
                  }}
                  disabled={isLoading}
                >
                  {SIMULATION_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {hasCustomModes && (
              <button
                type="button"
                className="btn-reset"
                onClick={() => handleModeChange({ supplierA: 'normal', supplierB: 'normal' })}
                disabled={isLoading}
              >
                Reset both to Normal
              </button>
            )}
            {configError && <p className="config-error">{configError}</p>}
          </div>
        </details>
      </section>
    </main>
  );
}
