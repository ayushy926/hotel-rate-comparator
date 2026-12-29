import { useEffect, useRef, useState, type FormEvent } from 'react';
import { searchHotels, updateSupplierModes } from './api/searchHotels';
import type { SearchUiState, SupplierModes } from './types';
import { SearchForm } from './components/SearchForm';
import { ResultCard } from './components/ResultCard';
import { ChaosPanel } from './components/ChaosPanel';
import { getDefaultDates } from './utils/dateUtils';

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
  return (
    <main className="page">
      <section className="card">
        <header className="header">
          <h1>Hotel Rate Comparator</h1>
          <p className="subtitle">
            Compares live rates from Supplier A and Supplier B via Temporal workflows.
          </p>
        </header>

        <SearchForm city={city} checkIn={checkIn} checkOut={checkOut}
          isLoading={isLoading} setCity={setCity} setCheckIn={setCheckIn}
          setCheckOut={setCheckOut} handleSubmit={handleSubmit} handleCancel={handleCancel} />
        <ResultCard state={state} />
        <ChaosPanel supplierModes={supplierModes} isLoading={isLoading}
          configError={configError} handleModeChange={handleModeChange} />
      </section>
    </main>
  );
}
