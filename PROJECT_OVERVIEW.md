# RESQ AI — Project Overview

> **AI-Assisted, Human-Controlled Multi-Modal Transport Disruption Recovery Orchestrator**  
> *(All operational data in this build is simulated for demonstration purposes.)*

---

## 1. Problem Statement

Major transport disruptions—such as severe storms, runway closures, aircraft technical faults, railway signal failures, and crew duty-limit breaches—create **cascading operational failures** across flights, trains, connecting passengers, crew rosters, and ground infrastructure.

In traditional operations centers:
- Teams rely on fragmented tools (separate flight schedules, rail logs, maintenance trackers, and passenger manifests).
- Impact assessment across multi-modal connections takes too long while delays compound.
- AI chatbots alone cannot be trusted to make safety-critical operational decisions without deterministic validation and human accountability.

---

## 2. Proposed Solution

**RESQ AI** unifies disruption detection, cascading network impact analysis, 6-agent AI recovery planning, deterministic business-rule validation, human-in-the-loop controller approval, atomic execution, passenger notification, and dynamic replanning into one continuous platform.

**Core principle:** *AI advises; deterministic business rules validate; human controllers decide.*

---

## 3. Key Capabilities

1. **Disruption Simulation & Detection:** 6 deterministic scenarios (`SEVERE_WEATHER`, `RUNWAY_CLOSURE`, `RAILWAY_SIGNAL_FAILURE`, `TRACK_POWER_FAILURE`, `AIRCRAFT_BREAKDOWN`, `TRAIN_BREAKDOWN`) plus 3 showcase scenarios (`DEMO-A`, `DEMO-B`, `DEMO-C`).
2. **Cascading Network Impact Analysis:** Computes affected flights, trains, passenger bookings, multi-modal connections (Minimum Connection Time rules), crew FDTL risks, and infrastructure health.
3. **6-Agent AI Orchestration:** Coordinates Disruption Detection, Impact Analysis, Infrastructure Triage, Recovery Planning, Passenger Experience, and Dynamic Replanning agents with optional Google Gemini advisory summaries and full deterministic fallback.
4. **Deterministic Validation & Simulation:** Scores and classifies every recovery option as `VALID`, `WARNING`, or `BLOCKED` using hard operational rules (no randomness).
5. **Controller Approval Workspace:** Side-by-side trade-off comparison, explicit `WARNING` constraint acknowledgement, `BLOCKED` enforcement, option modification (requiring fresh approval), and rejection.
6. **Atomic Recovery Execution:** Executes approved plans inside a Prisma database transaction, preventing duplicate execution and preserving full audit logs.
7. **Passenger Experience & Notifications:** Prioritizes affected passengers (VIP/Gold/Silver, special assistance, connections), generates idempotent notifications only *after* execution succeeds, and provides a PNR + email self-service lookup portal.
8. **Dynamic Monitoring & Replanning:** Detects operational drift (`OperationalChange` with deduplication), expires outdated plans (`EXPIRED`), and generates a fresh `V2` plan requiring new controller approval.

---

## 4. Technology Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | React 19, TypeScript, Vite 8, React Router v7, Lucide Icons |
| **Backend** | Node.js, Express, TypeScript, Zod validation |
| **Database** | SQLite (demo/dev) via Prisma ORM v6 (16 relational models, 6 migrations) |
| **AI Provider** | Google Gemini API (optional) + built-in deterministic fallback engine |
| **Testing** | Vitest + Supertest (63 automated integration & E2E tests) |

---

## 5. Major Modules (9 Application Views)

1. **Operations Command Center** — Live KPIs, active disruptions, monitoring cycle controls, recent changes, and agent activity.
2. **Disruption Management** — Disruption queue, scenario simulator, detail view, event timeline, and drift/replan triggers.
3. **Network Impact Analysis** — Affected flights, trains, passenger manifests, crew duty risks, and asset/work-order impact.
4. **Recovery Planning** — Strategy Comparison Matrix, deterministic metrics, confidence scores, and rule re-validation.
5. **Controller Approval Workspace** — Side-by-side option review, `WARNING` acknowledgement, modify/reject/approve, atomic execution, and audit trail.
6. **Passenger Management** — Affected passenger manifest, priority filters, notification generation/dispatch/retry, and self-service portal lookup.
7. **Asset Intelligence** — Fleet/infrastructure health scores, status filters, and engineering work orders.
8. **AI Agent Activity Center** — Visual 6-agent pipeline timeline, trigger/data/validation matrix, execution mode badges (`Deterministic` vs `AI Advisory`), and change detection log.
9. **System Settings** — Live backend health & uptime, auto-monitoring toggle, business rule thresholds, and confirmed demo-scenario reset.

---

## 6. AI Agent Architecture

Six specialized agents execute in a tracked workflow (`AgentRun` persisted per step):
1. **Disruption Detection Agent** — Validates disruption metadata, severity, and root asset.
2. **Network Impact Analysis Agent** — Summarizes affected services, passengers, connections, and crew risks from database records.
3. **Infrastructure Triage Agent** — Evaluates asset health, open work orders, repair estimates, and spare fleet availability.
4. **Recovery Planning Agent** — Generates 2–3 recovery strategies (`REBOOK_ALTERNATIVE`, `ASSET_SWAP`, `DELAY_HOLD`, etc.), runs deterministic simulation and validation.
5. **Passenger Experience Agent** — Prepares passenger prioritization and notification templates (held until execution).
6. **Dynamic Replanning Agent** — Compares live operational snapshots against the plan's baseline snapshot and triggers V2 replanning when feasibility drifts.

---

## 7. Business Rule Validation

Every recovery option is validated deterministically by `recoveryValidation.service.ts`:
- **Crew FDTL Limit:** Max 12-hour crew duty; flags standby crew shortages.
- **Minimum Connection Time (MCT):** 45 min (flight-to-flight), 60 min (flight-to-train).
- **Turnaround Buffers:** 30 min aircraft turnaround, 20 min train turnaround.
- **Asset & Infrastructure Readiness:** Blocks strategies that require unavailable spare aircraft/trainsets or faulted runways/tracks.
- **Hard Gates:** `BLOCKED` options cannot be approved or executed; `WARNING` options require explicit controller acknowledgement; notifications cannot be generated before `EXECUTED` status.

---

## 8. Expected Operational Benefits

- **Faster Triage:** Consolidates multi-modal flight, rail, asset, crew, and passenger impact into one view.
- **Zero Unchecked AI Actions:** Deterministic rule gates and mandatory human approval prevent unsafe or invalid recoveries.
- **Full Traceability:** Every agent handoff, controller decision, execution, notification, and replan event is recorded in `AuditLog` and the chronological timeline.

---

## 9. Current Limitations

- All telemetry, flight/rail schedules, and email/SMS dispatches are **simulated** (`isSimulated: true`).
- Uses SQLite and an in-process `Set<string>` concurrency lock (`activeReplanLocks`) suitable for single-instance demos.
- No production authentication/RBAC layer on controller endpoints (demo mode).
