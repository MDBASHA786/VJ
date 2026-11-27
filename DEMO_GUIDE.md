# RESQ AI — Demo Guide

> Operational Recovery & Disruption Management Platform  
> Built for demonstration purposes — all data is fully simulated.

---

## Project Overview

RESQ AI is an AI-assisted disruption recovery orchestration platform for airlines and railways.  
It detects operational disruptions, analyses their impact across flights, trains, passengers, crew and assets, runs a 6-agent AI pipeline to generate recovery options, and guides a human controller through the approval and execution workflow.

**Key capabilities:**
- Real-time disruption impact analysis
- 6-agent AI orchestration (fully deterministic fallback — no AI key required)
- Controller approval workflow with business-rule validation
- Recovery plan execution with atomic transactions
- Passenger notification management
- Dynamic operational monitoring and replanning
- Full audit trail and event timeline

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript + Vite + React Router |
| Backend | Node.js + Express + TypeScript |
| Database | SQLite (dev) via Prisma ORM |
| Validation | Zod |
| Testing | Vitest + Supertest |
| AI Provider | Google Gemini (optional — deterministic fallback always available) |

---

## Local Setup Instructions

### Prerequisites

- Node.js 20+ (LTS recommended)
- npm 10+

### 1. Clone or extract the project

```bash
# If using git:
git clone <repo-url>
cd VJ
```

### 2. Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Copy environment variables
cp .env.example .env
# Edit .env if needed (defaults work for local dev)

# Run database migrations
npx prisma migrate deploy

# Seed the demo dataset (safe — skips if data already exists)
npm run db:seed

# Start the backend server (development mode)
npm run dev
# Or start compiled production build:
npm run build && npm start
```

Backend runs on **http://localhost:4000**

### 3. Frontend Setup

```bash
cd resq-ai   # (from project root: cd ../resq-ai)

# Install dependencies
npm install

# Start the development server
npm run dev
```

Frontend runs on **http://localhost:5173**  
The Vite dev server proxies all `/api/*` requests to the backend at port 4000.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|---------|----------|---------|-------------|
| `DATABASE_URL` | Yes | `file:./dev.db` | Prisma database connection string |
| `PORT` | No | `4000` | Backend HTTP port |
| `NODE_ENV` | No | `development` | `development` or `production` |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin |
| `GEMINI_API_KEY` | No | _(blank)_ | Google Gemini API key — leave blank to run fully in simulation mode |
| `GEMINI_MODEL` | No | `gemini-2.0-flash` | Gemini model ID |
| `AI_TIMEOUT_MS` | No | `8000` | AI request timeout in milliseconds |

> **Important:** Never commit `.env` files. The `.gitignore` excludes them.  
> The application runs fully without a Gemini API key — all agents use the deterministic fallback.

### Frontend (`resq-ai/.env`)

| Variable | Required | Default | Description |
|---------|----------|---------|-------------|
| `VITE_API_BASE_URL` | No | _(empty — uses Vite proxy)_ | Backend API base URL for production deployment |

---

## Database Setup & Seed

```bash
cd backend

# Apply all migrations (safe on existing DB)
npx prisma migrate deploy

# Seed demo data (skips if data already exists)
npm run db:seed

# Force reseed — wipes ALL data and rebuilds from scratch:
npx tsx prisma/seed.ts --reset
```

> **Warning:** `--reset` wipes all data including any recovery plans and approvals made during a demo session. Use only when explicitly resetting for a new demo.

### Seed Contents

- 58 assets (aircraft, trainsets, runways, tracks, signals, power)
- 40 flights + 30 trains (70 combined services)
- 90 crew members
- 160 passengers + 210 bookings
- 5 pre-seeded disruption scenarios (D-001 to D-005)
- Sample work orders and audit logs

---

## Running Tests

```bash
cd backend

# Full test suite (Steps 1–9, 63 tests)
npm test

# TypeScript check
npx tsc --noEmit

# Production build
npm run build
```

```bash
cd resq-ai

# TypeScript + production build
npm run build
```

---

## Recommended Demo Scenario

The recommended demo scenario follows the complete operational workflow in sequence.

### Pre-Demo Checklist

1. Backend server running: `npm run dev` in `/backend`
2. Frontend server running: `npm run dev` in `/resq-ai`
3. Browser open at `http://localhost:5173`
4. Demo data loaded (seed confirmed)

---

## Complete Workflow Demonstration Sequence

### Stage 1 — Operations Command Center

1. Navigate to **Operations Command Center** (`/command-center`)
2. Review the live KPI summary: active disruptions, affected flights/trains, passengers impacted
3. Note the monitoring panel (Recent Operational Changes, Latest Agent Activities)
4. Click **Run Monitoring** to trigger a monitoring cycle

### Stage 2 — Disruption Detection

1. Navigate to **Disruption Management** (`/disruptions`)
2. Select an existing disruption (e.g. D-001 Severe Storm – LHR Hub) OR simulate a new one:
   - Click **Simulate Disruption**
   - Choose **Aircraft Breakdown** at BOM
   - Confirm the new disruption appears in the list
3. Open the disruption detail — review severity, affected location, root asset

### Stage 3 — Network Impact Analysis

1. Navigate to **Network Impact Analysis** (`/network-impact`)
2. Select the same disruption
3. Click **Run Impact Analysis**
4. Review: affected flights, affected trains, affected passengers, connecting journeys, crew risks, asset status
5. Confirm the impact summary updates

### Stage 4 — AI Agent Orchestration

1. Navigate back to **Disruption Management**
2. With the disruption selected, click **Run AI Agents**
3. Watch the 6-agent pipeline execute:
   - Disruption Detection
   - Network Impact Analysis
   - Infrastructure Triage
   - Recovery Planning
   - Passenger Experience
   - Dynamic Replanning Check
4. When complete, see the generated recovery plan and options

### Stage 5 — Controller Approval Workspace

1. Navigate to **Controller Approval Workspace** (`/approval-workspace`)
2. Find the pending recovery plan
3. Open it — review:
   - Disruption details and severity
   - Generated recovery options side-by-side
   - Validation status (VALID / WARNING / BLOCKED)
   - AI explanations and confidence scores
4. Select the recommended option
5. For WARNING options: acknowledge constraints
6. Add a rationale comment
7. Click **Approve**

### Stage 6 — Recovery Execution

1. With the plan APPROVED, click **Execute Recovery Plan**
2. The system atomically:
   - Marks bookings as REBOOKED
   - Updates flight/train statuses
   - Updates asset assignments
   - Records the execution in the audit trail
3. Plan status changes to EXECUTED

### Stage 7 — Passenger Notifications

1. Navigate to **Passenger Management** (`/passengers`)
2. Filter by **Affected** passengers
3. Navigate back to the recovery plan → click **Generate Notifications**
4. Review generated notifications per passenger
5. Click **Dispatch Notifications** to simulate delivery

### Stage 8 — Dynamic Replanning

1. Navigate to **Disruption Management**
2. Select an active disruption with an existing PENDING_APPROVAL plan
3. In the detail panel, click **Check Operational Drift**
4. If drift is detected, click **Trigger Dynamic Replan**
5. The system marks the old plan EXPIRED and generates a new PENDING_APPROVAL plan
6. Navigate to Approval Workspace to approve the new plan

### Stage 9 — System Settings & Monitoring

1. Navigate to **System Settings** (`/system-settings`)
2. Review backend health, uptime, environment
3. Toggle Auto-Monitoring on/off
4. Navigate to **AI Agent Activity Center** (`/agent-activity`)
5. Review all agent run logs and change detection history

---

## Expected Outputs

| Action | Expected Result |
|--------|----------------|
| Simulate disruption | New disruption created with PLANNING status |
| Run impact analysis | DisruptionImpact records for all affected services |
| Orchestrate agents | RecoveryPlan with PENDING_APPROVAL, 2+ options |
| Approve BLOCKED option | 409 error — cannot approve blocked option |
| Approve valid option | Plan moves to APPROVED status |
| Execute APPROVED plan | Plan moves to EXECUTED, services updated |
| Execute without approval | 400 APPROVAL_REQUIRED |
| Generate notifications | Notifications created per affected passenger |
| Generate notifications (not executed) | 400 — notifications require executed plan |
| Trigger replan | V1 EXPIRED, V2 PENDING_APPROVAL |
| Approve expired plan | 409 PLAN_NOT_APPROVABLE |
| Concurrent replan | 409 REPLAN_IN_PROGRESS for the second request |

---

## Known Limitations

| Limitation | Notes |
|-----------|-------|
| SQLite for persistence | Fine for demo; use PostgreSQL for production |
| In-process concurrency lock | Replan lock uses `Set<string>` — not distributed-safe |
| Simulated notifications | No real email/SMS delivery — all logged as SIMULATED |
| No authentication | Demo mode — no login required |
| Monitoring is not real-time | Based on DB state snapshots; no live ATC/PSS feeds |
| AI explanations optional | Gemini API key optional; deterministic fallback always works |
| No distributed caching | Each restart resets monitoring state |

---

## Deployment Instructions

### Option A: Same-Server Deployment (recommended for demo)

```bash
# Build both apps
cd backend && npm run build
cd ../resq-ai && npm run build

# Serve frontend static files via Express or nginx
# Start backend
cd backend && NODE_ENV=production node dist/server.js
```

Configure the backend to also serve the frontend's `dist/` folder in production, or use nginx to serve the frontend and proxy `/api` to the backend.

### Option B: Separate Frontend/Backend Deployment

**Backend** (e.g. Railway, Render, Fly.io):
1. Set environment variables: `DATABASE_URL`, `PORT`, `NODE_ENV=production`, `CORS_ORIGIN`
2. Run: `npm run build && node dist/server.js`
3. Run migrations on first deploy: `npx prisma migrate deploy && npx tsx prisma/seed.ts`

**Frontend** (e.g. Vercel, Netlify, Cloudflare Pages):
1. Set `VITE_API_BASE_URL=https://your-backend-url.com/api/v1`
2. Build: `npm run build`
3. Deploy the `dist/` folder

### Environment Variables for Production

```env
# backend/.env (production)
DATABASE_URL=postgresql://user:pass@host:5432/resq_ai
PORT=4000
NODE_ENV=production
CORS_ORIGIN=https://your-frontend-domain.com
GEMINI_API_KEY=your-key-here   # optional
```

```env
# resq-ai/.env (production)
VITE_API_BASE_URL=https://your-backend-domain.com/api/v1
```

### Health Check Endpoint

```
GET /api/v1/health
```

Returns:
```json
{
  "status": "ok",
  "service": "resq-ai-backend",
  "version": "0.1.0",
  "environment": "production",
  "isSimulated": true,
  "timestamp": "2026-11-28T...",
  "uptime": 1234
}
```

Use this endpoint for load balancer health checks.

---

## Manual Steps Before Production Deployment

1. Set all required environment variables in the production environment
2. Run `npx prisma migrate deploy` to apply database schema
3. Run `npx tsx prisma/seed.ts` to load demo data (skips if data already exists)
4. Verify the health check endpoint responds with `status: "ok"`
5. Test the full workflow using the demo scenario above
6. Configure CORS to allow only the production frontend domain

---

*RESQ AI — All operational data is simulated for demonstration purposes.*
