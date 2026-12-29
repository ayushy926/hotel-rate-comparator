# Hotel Rate Comparator (Temporal Workflows + Node.js + TypeScript + React)

Full-stack hotel search application powered by **Temporal.io** workflows. It queries two external hotel supplier APIs in parallel, handles retries, timeouts, and mid-flight cancellations, and returns the cheapest available hotel rate to a React TypeScript frontend.

---

## Screenshots

### Hotel Search Frontend (React + TypeScript)
![Hotel Rate Comparator UI](docs/screenshots/frontend-search-result.png)

### Temporal Web UI (`searchHotelsWorkflow` Executions)
![Temporal Web UI Workflows](docs/screenshots/temporal-web-ui.png)

---

## Architecture

- **`backend/`** — Express.js API, Mock Supplier APIs (`/supplierA/hotels`, `/supplierB/hotels`), Temporal Workflows, Temporal Activities, Temporal Worker, and Jest test suite.
- **`frontend/`** — React + Vite + TypeScript UI with search form (City, Check-in Date, Check-out Date), loading + cancel controls, result display, empty state, and error handling.
- **`docker-compose.yml`** — Local Temporal Server (`localhost:7233`) + Temporal Web UI (`http://localhost:8233`).

### Workflow Design (`searchHotelsWorkflow`)
1. Executes `fetchSupplierAHotels` and `fetchSupplierBHotels` **in parallel**.
2. Each supplier call runs inside its own Temporal `CancellationScope` paired with a **5-second timer** (`supplierTimeoutMs`, default `5000ms`):
   - If one supplier exceeds 5s, its activity is cancelled (`TRY_CANCEL` + `Context.current().cancellationSignal` aborts the HTTP `fetch`) and the workflow proceeds with the other supplier's result.
3. Each activity uses a Temporal retry policy (`maximumAttempts: 3`, `initialInterval: 200ms`, `backoffCoefficient: 2`), allowing transient failures (e.g., failing 2x before succeeding) to recover automatically.
4. Rate comparison (`selectBestHotelRate`) deterministically selects the lowest price, breaking ties in favor of **Supplier A** (then `hotelId`).
5. If both suppliers fail, the workflow throws a non-retryable `ApplicationFailure` (`ALL_SUPPLIERS_FAILED`). If both return empty lists, it returns `"No hotels found"`.
6. If the user cancels the HTTP request mid-way, the backend invokes `handle.cancel()`, cancelling the workflow's root scope and both in-flight activities gracefully.

---

## Prerequisites

- **Node.js** `>= 20` (tested on Node 24) and **npm** `>= 10`
- **Temporal Server** *(optional)* — a built-in local Temporal dev server + Web UI is bundled via `npm run dev:temporal` (Docker Compose and [Temporal CLI](https://docs.temporal.io/cli) are also supported)

---

## Setup Instructions

1. **Install dependencies** (from the repo root):
   ```bash
   npm install
   ```

2. **Start Temporal Server** (choose any option):
   - Built-in local dev server (no Docker or global CLI needed):
     ```bash
     npm run dev:temporal
     ```
   - Or Docker Compose:
     ```bash
     docker compose up -d
     ```
   - Or Temporal CLI:
     ```bash
     temporal server start-dev
     ```
   Temporal gRPC listens on `localhost:7233` and the Temporal Web UI is available at `http://localhost:8233`.

---

## Running the Application

### Quick Start (Single Terminal)
Starts Temporal Server + Web UI, Backend API, Temporal Worker, and React Frontend together:
```bash
npm run dev
```

### Or Run Each Service Separately
Open four terminals from the repository root:

1. **Start Temporal Server** (port `7233`, Web UI `http://localhost:8233`):
   ```bash
   npm run dev:temporal
   ```

2. **Start the Backend API & Mock Suppliers** (port `4000`):
   ```bash
   npm run dev:backend
   ```

3. **Start the Temporal Worker**:
   ```bash
   npm run dev:worker
   ```

4. **Start the React Frontend** (port `5173`, proxying `/api` to `http://localhost:4000`):
   ```bash
   npm run dev:frontend
   ```

Open `http://localhost:5173` in your browser. Use the collapsible **Demo / Supplier Simulation Controls** panel at the bottom of the form to test delays, >5s timeouts, flaky retries, empty responses, and server errors live.

### Additional Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start all 4 services (Temporal, backend, worker, frontend) in one terminal |
| `npm run dev:temporal` | Start built-in local Temporal dev server + Web UI (no Docker needed) |
| `npm run dev:backend` | Run Express API + mock supplier endpoints in watch mode |
| `npm run dev:worker` | Run Temporal Worker in watch mode |
| `npm run dev:frontend` | Run React + Vite dev server |
| `npm test` | Run all backend (unit, Temporal workflow, API) and frontend (Vitest) tests |
| `npm run typecheck` | Type-check both `backend` and `frontend` |
| `npm run build` | Production build for `backend` and `frontend` |

---

## Environment Variables (Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | Backend HTTP port |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal Server gRPC address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-search-queue` | Temporal task queue name |
| `SUPPLIER_A_URL` | `http://localhost:4000/supplierA/hotels` | Supplier A endpoint URL |
| `SUPPLIER_B_URL` | `http://localhost:4000/supplierB/hotels` | Supplier B endpoint URL |
| `SUPPLIER_TIMEOUT_MS` | `5000` | Per-supplier timeout in milliseconds |
| `SUPPLIER_A_MODE` | `normal` | Default simulation mode for Supplier A (`normal`, `delay`, `timeout`, `empty`, `error`, `flaky`, `random`) |
| `SUPPLIER_B_MODE` | `normal` | Default simulation mode for Supplier B |

---

## API Endpoints

- `POST /api/search-hotels` — Runs `searchHotelsWorkflow` for `{ city, checkIn, checkOut }` and returns the cheapest hotel, `workflowId`, `durationMs`, and `supplierSummaries`.
- `GET /api/suppliers/config` / `POST /api/suppliers/config` — Read or update live mock supplier simulation modes (`supplierA`, `supplierB`).
- `GET /supplierA/hotels?city=Paris&checkIn=2026-06-01&checkOut=2026-06-05`
- `GET /supplierB/hotels?city=Paris&checkIn=2026-06-01&checkOut=2026-06-05`

Returns an array of `{ hotelId, name, price }`. Supports `?mode=` overrides:
- `normal` — standard response
- `delay&delayMs=1500` — artificial latency
- `timeout` — delays >5s to trigger workflow timeout cancellation
- `empty` — returns `[]`
- `error` — returns HTTP 500
- `flaky&failCount=2` — returns HTTP 503 for the first `N` attempts, then succeeds
- `random` — randomly mixes normal, delay, empty, error, and timeout behaviors

---

## Running Tests

Tests run completely standalone using `@temporalio/testing`'s ephemeral time-skipping Temporal server (no external Docker/Temporal process required):

```bash
npm test
```

### Scenario Coverage

| Category | Scenario | Covered In |
| --- | --- | --- |
| Basic | Supplier A cheaper | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts` |
| Basic | Supplier B cheaper | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts` |
| Basic | Both return same rate (deterministic pick: Supplier A) | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts` |
| Basic | Supplier A fails, B succeeds | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts` |
| Basic | Both fail -> error | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts`, `apiAndSuppliers.test.ts` |
| Basic | One returns empty -> use available | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts` |
| Basic | Both return empty -> "No hotels found" | `rateComparator.test.ts`, `searchHotelsWorkflow.test.ts`, `apiAndSuppliers.test.ts` |
| Advanced | One supplier takes >5s -> cancel slow activity, proceed with other | `searchHotelsWorkflow.test.ts` |
| Advanced | Supplier A fails 2x before success -> succeeds within retry policy | `searchHotelsWorkflow.test.ts`, `apiAndSuppliers.test.ts` |
| Advanced | User cancels mid-way -> workflow stops gracefully | `searchHotelsWorkflow.test.ts`, `apiAndSuppliers.test.ts` |
| Frontend | Form validation, loading + cancel, result/metadata, empty & error UI | `frontend/src/App.test.tsx` |

---

## Assumptions & Known Limitations

- **Mock suppliers co-hosted by default**: `/supplierA/hotels` and `/supplierB/hotels` are mounted on the same Express server as `/api/search-hotels` for simple local setup, and can be pointed to external URLs via `SUPPLIER_A_URL` / `SUPPLIER_B_URL`.
- **Single-currency pricing**: Prices are assumed to be in USD and represent the total/nightly comparable rate returned by both suppliers.
- **Deterministic tie-breaking**: When both suppliers return the exact same lowest price, `Supplier A` is deterministically preferred.
- **Flaky counter scope**: In-memory flaky attempt counters in the mock supplier router reset on server restart.
- **Partial failure with empty response**: If one supplier fails/times out and the other succeeds with an empty list (`[]`), the workflow returns `"No hotels found"` rather than an error, since at least one supplier responded successfully.
