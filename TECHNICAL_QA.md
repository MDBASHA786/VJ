# RESQ AI — Technical Q&A for Judges

> Grounded strictly in the actual RESQ AI codebase and verified behavior.

---

### 1. What problem does RESQ AI solve?
Transport disruptions (storms, runway closures, aircraft/train breakdowns, signal failures) trigger cascading delays across multi-modal flights, feeder trains, connecting passengers, crew duty rosters, and ground infrastructure. RESQ AI replaces fragmented manual coordination with a unified workflow: detection → impact analysis → 6-agent recovery planning → rule validation → controller approval → atomic execution → passenger notification → dynamic replanning.

### 2. Why is AI needed here?
During a major disruption, controllers must synthesize large volumes of heterogeneous operational data (fleet health, work orders, crew limits, passenger tiers, and route alternatives) under time pressure. AI agents accelerate triage, summarize complex multi-table impacts in plain language, and explain the trade-offs between candidate recovery strategies.

### 3. Why use multiple agents instead of one prompt?
Separating responsibilities into 6 focused agents (`DisruptionDetection`, `ImpactAnalysis`, `InfrastructureTriage`, `RecoveryPlanning`, `PassengerExperience`, `DynamicReplanning`) keeps each step auditable, modular, and inspectable. Each agent's inputs, outputs, confidence, execution mode, and handoff target are persisted individually in the `AgentRun` table and displayed in the AI Agent Activity Center.

### 4. How are AI outputs validated?
AI outputs are **strictly advisory** and never directly modify operational records. Every recovery option is evaluated by the deterministic `recoveryValidation.service.ts` engine, which checks hard operational constraints (crew FDTL limits, spare aircraft/trainset availability, faulted infrastructure, Minimum Connection Time, and turnaround buffers) and assigns `VALID`, `WARNING`, or `BLOCKED`.

### 5. How is passenger impact calculated?
`impactAnalysis.service.ts` queries actual database records (`Flight`, `Train`, `Booking`, `Passenger`, `CrewMember`, `Asset`) linked to the disruption's location and related hubs. It counts affected bookings, flags connecting journeys violating Minimum Connection Time (45 min flight-to-flight, 60 min flight-to-train), and identifies VIP/Gold/Silver and special-assistance passengers.

### 6. How are recovery options ranked and compared?
`recoverySimulation.service.ts` computes deterministic metrics (estimated cost, recovery time, expected delay, services recovered, passengers recovered/remaining, and connection feasibility) with zero randomness. Options are ranked by validation status (`VALID` before `WARNING`, never recommending `BLOCKED`), passenger recovery, delay reduction, and confidence score.

### 7. How is safety maintained?
- `BLOCKED` options are rejected with HTTP `400`/`409` if someone attempts to approve or execute them.
- `WARNING` options require explicit `acknowledgeWarnings: true` before approval.
- Live revalidation runs right before approval (`409 PLAN_OUTDATED` if operational drift occurred) and before execution (`409 PLAN_EXPIRED`).
- Execution runs inside an atomic `prisma.$transaction` with duplicate-execution protection (`409 ALREADY_EXECUTED`).

### 8. Why is human approval mandatory?
Transport recovery carries safety, regulatory (FDTL), financial, and passenger-welfare accountability. RESQ AI enforces a hard state-machine gate (`PENDING_APPROVAL` → `APPROVED` → `EXECUTED`): no agent or monitoring job can approve or execute a plan, and modifying an option resets its approval so a controller must re-approve.

### 9. How does dynamic replanning work?
Each generated `RecoveryPlan` stores a baseline operational snapshot (`snapshotJson`). During monitoring (`POST /monitoring/run` or polling) or manual drift checks, `changeDetection.service.ts` compares live DB state to that snapshot and records deduplicated `OperationalChange` rows (`dedupKey`). When feasibility is affected, `agentOrchestrator.triggerDynamicReplan` acquires a per-disruption lock (`activeReplanLocks`), marks the outdated plan `EXPIRED` in a transaction, and generates `V2` as `PENDING_APPROVAL`.

### 10. What happens if the AI provider is unavailable?
`aiProvider.service.ts` wraps Gemini calls with a configurable timeout (`AI_TIMEOUT_MS`). If `GEMINI_API_KEY` is missing, times out, or returns invalid output, the system automatically uses its deterministic fallback generator, sets `fallbackUsed: true`, and continues without crashing.

### 11. What is simulated and what is actually integrated?
- **Actually integrated (real code & persistence):** Express REST API, Zod validation, Prisma ORM + SQLite database (16 models, 6 migrations), deterministic impact/validation/simulation engines, transactional execution, deduplicated change detection, immutable audit logs, and all 9 React modules.
- **Simulated (`isSimulated: true`):** Airline/rail schedules, asset telemetry, disruption injection, email/SMS/push delivery (`notificationProvider.service.ts`), and monitoring feeds.

### 12. How would the system scale to real transport operations?
1. Swap SQLite `DATABASE_URL` to a managed PostgreSQL cluster.
2. Replace the in-process `activeReplanLocks` `Set<string>` with a Redis distributed lock.
3. Connect `disruptionSimulator` / `monitoring.service.ts` inputs to live ATC/PSS/SCADA event streams (e.g., Kafka), and wire `notificationProvider.service.ts` to real SMTP/SMS gateways.
4. Add OAuth2/OIDC authentication and role-based access control (RBAC) for controllers and passengers.
