# ReliefSwarm (PS 02: Autonomous Emergency Response & Supply Chain Logistics Swarm)

AI-powered emergency logistics and disaster-response coordination platform built for **PS 02: Autonomous Emergency Response & Supply Chain Logistics Swarm**. ReliefSwarm continuously evaluates river/weather telemetry, corroborates road hazards, reserves cold-chain supplier stock with atomic two-phase leases, optimizes multi-modal relief routes around flooded corridors, and supports offline field operations across blackouts.

---

## 7-Parameter Evaluation Matrix

| Parameter | How ReliefSwarm Addresses It | Primary Evidence & Files |
| :--- | :--- | :--- |
| **1. Code Quality** | Strict TypeScript (`tsc --noEmit`), modular domain engines/routes/repositories, flat ESLint (`0` errors/`0` warnings), clean semantic React components | `eslint.config.js`, `tsconfig.json`, `server/`, `src/` |
| **2. Security** | Server-side `.env` secrets only (`security.test.ts` scans for leaked keys/PINs), HMAC JWT + scrypt offline PIN, RBAC guards, Helmet CSP, CORS allowlist, Zod validation, prompt-injection firewall | `server/config.ts`, `server/middleware/auth.ts`, `server/services/geminiService.ts`, `tests/security.test.ts` |
| **3. Efficiency** | Lean `114.78 kB` app entry bundle (`21.03 kB` gzip) with lazy-loaded WebGL MapLibre, Service Worker offline shell cache, M0-safe MongoDB pooling (`maxPoolSize: 15`, `5s` failover) + SQLite WAL, warm-start 2-Opt ALNS solver | `vite.config.ts`, `public/sw.js`, `server/storage/mongoStore.ts`, `server/storage/sqliteStore.ts`, `server/engine/vrpOptimizer.ts` |
| **4. Testing** | 7 Vitest suites (27 unit, integration, security, SQLite/MongoDB persistence & simulation tests) + real Chromium Playwright E2E verifying WebGL rendering, offline sync & reload durability | `tests/*.test.ts`, `tests/e2e/reliefswarm.e2e.spec.ts`, `.github/workflows/ci.yml` |
| **5. Accessibility** | Semantic HTML5 (`header`, `main`, `nav`, `aside`, `section`, `article`, `dl`/`dt`/`dd`), skip links, `aria-live`, full ARIA tablist/switch bindings, and `axe-core` WCAG validation with `0` violations across all 5 views | `src/components/**`, `tests/ui.a11y.test.tsx` |
| **6. Alignment** | Full PS 02 workflow: continuous Open-Meteo river/weather tracking, Bayesian road anti-spoofing, FEFO cold-chain two-phase stock leases, multi-modal routing, offline CRDT blackout queue, EDXL-RM/CAP v1.2 audit ledger | `server/services/swarmCoordinator.ts`, `server/engine/*`, `src/components/roles/*` |
| **7. Google Services** | Server-side Google Gemini integration (`GEMINI_API_KEY` via `x-goog-api-key`) powering semantic SOS/hazard intake parsing and OptiGuide "what-if" logistics reasoning with deterministic blackout fallback | `server/services/geminiService.ts`, `server/routes/intakeRoutes.ts` |

---

## Core Architecture & Features

- **Multi-Agent Swarm Pipeline (`server/services/swarmCoordinator.ts`, `server/engine/`)**
  - **Hazard Fusion Agent (`bayesianHazard.ts`):** Bayesian road-passability scoring fusing gauges, SAR imagery, vehicle telemetry, verified responders, and crowd reports with anti-spoofing corroboration (a single unverified crowd SMS cannot close a highway).
  - **Supplier & Cold-Chain Agent (`supplierLease.ts`):** Two-phase commit (`soft_reserved` → `committed`) stock reservations with FEFO cold-chain batch ordering and 2–8°C holdover tracking.
  - **Routing Optimizer Agent (`vrpOptimizer.ts`):** Warm-start VRPTW solver with intra-route 2-Opt local search refinement, multi-modal truck/boat transfers, and fuel/cold-chain hard constraints.
  - **Semantic Intake & OptiGuide Copilot (`geminiService.ts`):** Google Gemini structured intake parsing (`server/routes/intakeRoutes.ts`) and operational "what-if" copilot with deterministic offline fallback.
- **Tactical WebGL UI & Role Views (`src/`)**
  - **Zero-PII Pre-Auth Login (`LoginPage`):** Live server readiness check + optional **6-digit Offline Shift PIN** unlock without hardcoded client secrets.
  - **Swarm Command D+ Workspace (`CommandCenter`):** Left navigation rail, interactive **MapLibre GL JS** WebGL tactical map (`TacticalMap`) + decision cards + Gemini swarm composer, and right corridor/supply telemetry inspector.
  - **Driver Cockpit (`DriverCockpit`):** Field delivery confirmation and flood reporting with local outbox capture and automatic CRDT conflict-fenced merge (`crdtSync.ts`) when reconnecting online.
  - **Regional Supplier Portal (`SupplierPortal`) & Safety Audit Console (`AuditConsole`):** Supplier lease commit UI, Bayesian spoof testing, prompt-injection quarantine logs, signed `CAP-v1.2` / `EDXL-RM` / `WHO-VAR` audit trails, and live DB sync checks.
- **Hybrid Persistence (`server/storage/`)**
  - **Local SQLite WAL (`sqliteStore.ts` via Node `node:sqlite`):** Synchronous local durability on disk (`data/reliefswarm.db`) that survives server restarts and network blackouts.
  - **MongoDB Atlas (`mongoStore.ts` via official `mongodb` driver):** Optional dual-write cloud replication with M0-safe pool sizing (`maxPoolSize: 15`, `minPoolSize: 2`), `5s` failover timeout, `$jsonSchema` validation, and indexed collections (`swarm_theaters`, `audit_events`, `quarantine_events`, `dispatch_ledger`).
- **Security & PWA Resilience**
  - Server-side secrets only (`.env`), HMAC session tokens, RBAC route guards, Helmet CSP, CORS restrictions, Zod request validation, prompt-injection firewall (`detectPromptInjection`), and Service Worker offline caching (`public/sw.js`).

---

## Requirements

- **Node.js `22.5+` / `24.x`** (uses built-in `node:sqlite`)
- **npm**

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your server-side settings:
   ```bash
   cp .env.example .env
   ```
   Variables supported in `.env` (never prefix secrets with `VITE_`):
   - `GEMINI_API_KEY`: Google Gemini API key (optional; falls back cleanly to deterministic parser if omitted)
   - `GEMINI_MODEL`: Default `gemini-3.5-flash-lite`
   - `MONGODB_URI` / `MONGODB_DB_NAME`: Optional MongoDB Atlas connection string & database name (`reliefswarm`); when unset or offline, SQLite WAL (`data/reliefswarm.db`) handles persistence automatically
   - `AUTH_SECRET`: Server JWT signing secret (`>= 16` chars in production)
   - `OFFLINE_SHIFT_PIN`: 6-digit emergency offline unlock PIN

3. **Run in Development (`API + Vite HMR`):**
   ```bash
   npm run dev
   ```
   - Frontend dev server: `http://localhost:5173` (proxies `/api` to `:3001`)
   - API server: `http://localhost:3001`

4. **Build & Run Production Server:**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
   Open `http://localhost:3001`.

5. **Deploy Full-Stack on Vercel (`vercel.json` + `api/index.ts`):**
   - Import your Git repository in Vercel (**Add New -> Project**) or deploy with `npx vercel --prod`.
   - Vercel uses Node `24.x` (`package.json` `engines.node`), builds `dist/` via `npm run build`, and routes `/api/*` through `api/index.ts`.
   - Set environment variables in **Vercel Project Settings -> Environment Variables**:
     - `GEMINI_API_KEY`, `AUTH_SECRET` (`>= 16` chars), `OFFLINE_SHIFT_PIN` (6 digits), and optional `MONGODB_URI` + `MONGODB_DB_NAME=reliefswarm` (falls back to `/tmp/reliefswarm.db` per container if omitted).

6. **Deploy Full-Stack on Netlify (`netlify.toml` + `netlify/functions/api.ts`):**
   - Connect your Git repository to Netlify (or deploy via Netlify CLI `npx netlify deploy --build --prod`).
   - Netlify runs `npm run build`, publishes `dist/`, and maps `/api/*` to the serverless Express adapter at `netlify/functions/api.ts`.
   - Set environment variables in **Netlify Site Configuration -> Environment Variables**:
     - `GEMINI_API_KEY` (optional; deterministic fallback active if omitted)
     - `AUTH_SECRET` (`>= 16` chars recommended across serverless cold starts)
     - `MONGODB_URI` & `MONGODB_DB_NAME=reliefswarm` (recommended for persistent cloud storage; falls back to `/tmp/reliefswarm.db` per container when unset)

---

## Verification & Automated Tests

Run all verification gates from the project root:

```bash
npm run lint      # ESLint across client, server, and test TypeScript files
npm test          # Vitest suite (engine, simulation, persistence, security, API RBAC, axe-core a11y)
npm run build     # TypeScript type-check (tsc --noEmit) + Vite production bundle
npm run test:e2e  # Playwright Chromium E2E (WebGL MapLibre, offline toggle + CRDT sync, firewall, SQLite reload)
```

### Test Suites Included (`tests/`)
- `tests/engine.test.ts`: Bayesian hazard evaluation, FEFO lease commits, CRDT fencing, and VRP feasibility
- `tests/simulation.test.ts`: Flooded corridor diversion, multi-modal relays, and 100/500-node routing scale benchmarks
- `tests/persistence.test.ts`: SQLite WAL durability across simulated `SwarmStore` restarts
- `tests/mongoPersistence.test.ts`: MongoDB pool config, schema validators/indexes, reload hydration, and SQLite failover contracts (in-memory DB stub)
- `tests/api.integration.test.ts`: Zero-PII `/api/auth/readiness`, RBAC (`403` vs `200`), hazard reporting, and firewall `422` tests
- `tests/security.test.ts`: Static secret/PIN scan, prompt-injection/XSS/SQLi blocking, and tampered JWT rejection
- `tests/ui.a11y.test.tsx`: Automated `axe-core` WCAG checks across `LoginPage`, `CommandCenter`, `DriverCockpit`, `SupplierPortal`, and `AuditConsole`
- `tests/e2e/reliefswarm.e2e.spec.ts`: End-to-end Chromium browser verification

---

## Key API Endpoints

| Method & Path | Auth | Purpose |
| :--- | :---: | :--- |
| `GET /api/health` | Public | Server readiness, Gemini config flag, and active DB telemetry (no secrets exposed) |
| `GET /api/auth/readiness` | Public | Pre-auth status bar (`pwaOfflineCapable`, weather feed source; zero PII/GPS) |
| `POST /api/auth/login` | Public | Issue role-scoped JWT session + offline edge lease |
| `GET /api/swarm/state` | Bearer | Current operational basin snapshot, routes, depots, leases, and DB status |
| `POST /api/swarm/optimize` | Commander/Dispatcher | Re-run Bayesian hazard + ALNS route optimization |
| `POST /api/swarm/decision` | Commander/Dispatcher | Approve, hold, lock, or override a relief dispatch card |
| `POST /api/swarm/hazards/report` | Bearer | Submit flood corridor telemetry (subject to Bayesian corroboration) |
| `POST /api/swarm/suppliers/commit` | Supplier/Commander | Commit atomic FEFO supplier inventory lease |
| `POST /api/swarm/sync/outbox` | Bearer | Merge offline field CRDT updates idempotently |
| `POST /api/swarm/db-sync` | Bearer | Flush/verify MongoDB sync state and return status |
| `POST /api/intake/parse` | Bearer | Prompt-injection firewall + Gemini/fallback emergency intake parser |
| `POST /api/intake/explain` | Bearer | OptiGuide "what-if" explainer copilot |

---

## Submission Hygiene Note

- Keep `.env` untracked (ignored by `.gitignore`) when pushing to Git or exclude `.env`, `node_modules/`, `data/`, and `test-results/` when creating submission archives.
