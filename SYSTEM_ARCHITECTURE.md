# RESQ AI — System Architecture

> Architecture reference for the RESQ AI platform (Frontend, Backend, Database, 6-Agent Pipeline, Validation, Approval, Execution, Notifications, and Dynamic Replanning).

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph UI["Frontend (React 19 + TypeScript + Vite)"]
        Header["TopHeader + DemoModeBar (7-Stage Guide)"]
        Mods["9 Modules: Command Center | Disruptions | Impact | Planning | Approval | Passengers | Assets | Agents | Settings"]
        ApiClient["API Client (src/services/api.ts)"]
    end

    subgraph Backend["Backend (Node.js + Express + TypeScript)"]
        Routes["Express Router (/api/v1/* + Zod Validation)"]
        Sim["Disruption Simulator & Demo Service"]
        Impact["Impact Analysis Service (MCT + FDTL Rules)"]
        Orch["6-Agent Orchestrator (AI Advisory + Deterministic Fallback)"]
        Rules["Validation & Simulation Engine (VALID / WARNING / BLOCKED)"]
        Approval["Controller Approval & Atomic Execution ($transaction)"]
        Notif["Notification & Passenger Portal Service"]
        Monitor["Monitoring & Change Detection (OperationalChange)"]
    end

    subgraph External["Optional AI Provider"]
        Gemini["Google Gemini API (Advisory Only)"]
    end

    subgraph DB["SQLite via Prisma ORM (16 Models)"]
        Tables["Disruption | DisruptionImpact | Flight | Train | Asset | CrewMember | Passenger | Booking | WorkOrder | AgentRun | RecoveryPlan | RecoveryOption | ControllerDecision | Notification | OperationalChange | AuditLog"]
    end

    Header --> ApiClient
    Mods --> ApiClient
    ApiClient -->|"HTTP JSON /api/v1"| Routes
    Routes --> Sim
    Routes --> Impact
    Routes --> Orch
    Routes --> Approval
    Routes --> Notif
    Routes --> Monitor

    Orch -->|"Optional Advisory"| Gemini
    Orch --> Rules
    Approval --> Rules
    Monitor --> Orch
    Sim --> DB
    Impact --> DB
    Orch --> DB
    Approval --> DB
    Notif --> DB
    Monitor --> DB
```

---

## 2. Frontend Architecture (`resq-ai/`)

- **Framework:** React 19 + TypeScript + Vite 8 (`resq-ai/vite.config.ts` proxies `/api` to `http://localhost:4000` in dev; `VITE_API_BASE_URL` configures production URLs).
- **Shell & Navigation:** `AppShell.tsx` hosts `Sidebar.tsx` (9 fixed operational modules), `TopHeader.tsx` (live clock, status pill, Demo Mode toggle), and `DemoModeBar.tsx` (collapsible hackathon walkthrough).
- **API Layer:** `src/services/api.ts` centralizes typed `fetch` calls, query serialization, and `ApiError` handling.

---

## 3. Backend Architecture (`backend/src/`)

- **Entry & Middleware:** `server.ts` validates `DATABASE_URL` and starts Express (`app.ts`) with CORS (`CORS_ORIGIN`), JSON body limit (`1mb`), Zod request validation (`validate.ts`), and environment-aware `errorHandler.ts`.
- **Layered Structure:**
  - `routes/index.ts` — REST endpoints under `/api/v1`.
  - `controllers/` — HTTP request/response mapping (`operational`, `asset`, `disruption`, `approval`, `passenger`, `monitoring`, `demo`).
  - `services/` — Domain logic, transactions, validation, simulation, monitoring, and audit logging.
  - `agents/agentOrchestrator.ts` — Multi-agent coordination and dynamic replanning locks.

---

## 4. Database Design Overview (`backend/prisma/schema.prisma`)

16 relational models managed with Prisma migrations:
- **Core Operations:** `Asset`, `Flight`, `Train`, `CrewMember`, `Passenger`, `Booking`, `WorkOrder`.
- **Disruption & Impact:** `Disruption`, `DisruptionImpact`.
- **AI & Recovery:** `AgentRun`, `RecoveryPlan` (with `snapshotJson`, `version`, `status`), `RecoveryOption` (`validationStatus`, `constraintsJson`, `isModified`, `isRejected`).
- **Governance & Lifecycle:** `ControllerDecision`, `Notification` (unique `idempotencyKey`), `OperationalChange` (unique `dedupKey`), `AuditLog`.

---

## 5. AI Agent Orchestration & Deterministic Validation

1. `agentOrchestrator.orchestrateDisruption(disruptionId)` executes 6 agents sequentially and persists each `AgentRun` (`inputJson`, `outputJson`, `executionMode`, `providerUsed`, `fallbackUsed`, `confidence`).
2. `aiProvider.service.ts` calls Gemini when `GEMINI_API_KEY` is configured and within `AI_TIMEOUT_MS`; otherwise it seamlessly falls back to deterministic advisory text without throwing.
3. `recoveryValidation.service.ts` and `recoverySimulation.service.ts` compute all operational metrics and assign `VALID`, `WARNING`, or `BLOCKED` deterministically.

---

## 6. Controller Approval & Recovery Execution Workflow

1. **Approval (`controllerApproval.service.ts`):**
   - Rejects `EXPIRED`, `EXECUTED`, `EXECUTING`, or `REJECTED` plans (`409 PLAN_NOT_APPROVABLE`).
   - Checks `checkDynamicReplan` for live operational drift (`409 PLAN_OUTDATED`).
   - Re-validates the selected option against current DB state; blocks `BLOCKED` options; requires `acknowledgeWarnings: true` for `WARNING` options.
2. **Execution (`recoveryExecution.service.ts`):**
   - Enforces `status === 'APPROVED'` (`400 APPROVAL_REQUIRED`) and blocks duplicates (`409 ALREADY_EXECUTED`).
   - Executes inside `prisma.$transaction`, updating impacted services, bookings (`REBOOKED`), and plan status (`EXECUTED`), and writes `ControllerDecision` + `AuditLog`.

---

## 7. Passenger Notification Workflow

- `notification.service.ts` enforces that the plan is `EXECUTED` before generating notifications.
- Prioritizes passengers by loyalty tier (`VIP`/`GOLD`/`SILVER`), `specialNeeds`, and connecting journeys.
- Uses `idempotencyKey` to prevent duplicate notifications; masks contact details (`***1234`, `jo***@domain`); supports simulated dispatch and failed-notification retry (`POST /notifications/:id/retry`).
- `passengerPortal.service.ts` provides authenticated demo self-service lookup via `PNR + email`.

---

## 8. Dynamic Monitoring & Replanning

- `monitoring.service.ts` runs a concurrency-guarded cycle (manual `POST /monitoring/run` or configurable `setInterval`).
- `changeDetection.service.ts` compares live DB state to `RecoveryPlan.snapshotJson`, creating deduplicated `OperationalChange` rows (`DURATION_INCREASED`, `SEVERITY_CHANGED`, `ASSET_UNAVAILABLE`, `OPTION_INVALIDATED`, etc.).
- `agentOrchestrator.triggerDynamicReplan` acquires an in-process per-disruption lock (`activeReplanLocks`), marks the outdated plan `EXPIRED` inside a transaction, and orchestrates `V2` as `PENDING_APPROVAL`—requiring fresh controller approval.
- A disruption transitions to `RESOLVED` only after monitoring verifies all impacted services and its root asset have recovered.
