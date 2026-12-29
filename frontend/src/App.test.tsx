import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

describe('App (Frontend Unit Tests)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates empty city and invalid date range before submitting', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<App />);

    const cityInput = screen.getByLabelText(/city/i);
    await user.clear(cityInput);
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/please enter a city/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.type(cityInput, 'Paris');
    const checkIn = screen.getByLabelText(/check-in date/i);
    const checkOut = screen.getByLabelText(/check-out date/i);
    await user.clear(checkIn);
    await user.type(checkIn, '2026-08-10');
    await user.clear(checkOut);
    await user.type(checkOut, '2026-08-05');
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/after check-in/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows loading state and renders hotel result with supplier summaries and workflow link', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          found: true,
          workflowId: 'hotel-search-abc-123',
          durationMs: 215,
          hotel: {
            hotelId: 'supB-par-2',
            name: 'Montmartre Charm Hotel',
            price: 170,
            supplier: 'Supplier B',
          },
          supplierSummaries: [
            { supplier: 'Supplier A', status: 'ok', lowestPrice: 185, count: 2 },
            { supplier: 'Supplier B', status: 'ok', lowestPrice: 170, count: 2 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    await waitFor(() => {
      expect(screen.getByTestId('hotel-result')).toBeInTheDocument();
    });
    expect(screen.getByText('Montmartre Charm Hotel')).toBeInTheDocument();
    expect(screen.getByText('$170.00')).toBeInTheDocument();
    expect(screen.getByText('Supplier B')).toBeInTheDocument();
    expect(screen.getByText('215 ms')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'hotel-search-abc-123' })).toHaveAttribute(
      'href',
      'http://localhost:8233/namespaces/default/workflows/hotel-search-abc-123',
    );
  });

  it('displays "No hotels found" when backend returns found: false', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          found: false,
          message: 'No hotels found',
          workflowId: 'hotel-search-empty',
          durationMs: 90,
          supplierSummaries: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('No hotels found');
    });
  });

  it('displays error banner when backend fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Both hotel suppliers failed' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Both hotel suppliers failed');
    });
  });

  it('allows cancelling an in-flight search request', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /find best rate/i }));

    const cancelBtn = await screen.findByRole('button', { name: /cancel/i });
    await user.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/search was cancelled/i);
    });
  });
});
