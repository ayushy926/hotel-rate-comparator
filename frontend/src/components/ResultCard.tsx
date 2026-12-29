import type { SearchUiState } from '../types';
import { SupplierPill } from './SupplierPill';

const TEMPORAL_UI_BASE_URL =
  (import.meta.env.VITE_TEMPORAL_UI_URL as string | undefined) ?? 'http://localhost:8233';

export function ResultCard({ state }: { readonly state: SearchUiState }) {
  return (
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
  );
}
