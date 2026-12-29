import type { SupplierName, SupplierSummary } from '../types';

export function SupplierPill({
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
