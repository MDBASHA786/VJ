# RESQ AI — Hackathon Live Demo Script (5–7 Minutes)

> Designed for a crisp, memorable 5–7 minute live demonstration to hackathon judges.

---

## Pre-Demo Setup (30 seconds before presenting)

1. Ensure backend (`http://localhost:4000`) and frontend (`http://localhost:5173`) are running.
2. Open `http://localhost:5173` in Chrome/Edge.
3. Click **Demo Mode** in the top-right header to open the **Hackathon Live Showcase Guide**.
4. *(Optional clean slate)* In **System Settings**, confirm demo data is loaded (or use **Reset Demo Scenarios** if you ran earlier rehearsals).

---

## Minute 0:00 – 0:45 | Opening Problem Statement

**What to show:** Stage 1 — **Operations Command Center** (`/command-center`)

**What to say:**
> "When a major storm, runway closure, or rail signal failure hits a transport network, delays don't stay isolated—they cascade across flights, feeder trains, connecting passengers, crew duty limits, and maintenance assets. Today, controllers juggle disconnected tools while passengers wait in the dark.  
> **RESQ AI** is an AI-assisted, human-controlled disruption recovery orchestrator. Notice our **DEMO MODE · SIMULATED DATA** banner—every metric here is backed by a live relational database with 70 flights/trains, 58 assets, and 160 passengers."

---

## Minute 0:45 – 1:45 | Scenario Preparation & Cascading Impact

**What to do:**
1. In the Demo Mode bar, select **Scenario A: Severe Weather Disruption (BOM Hub)** and click **Prepare Scenario**.
2. Click **Stage 2: Disruption Detection** → point out `DEMO-A`, severity `CRITICAL`, and root asset `BOM-RWY-27R`.
3. Click **Stage 3: Cascading Impact** (`/network-impact`) → select `DEMO-A`.

**What to say:**
> "With one click, RESQ AI detects the severe weather cell at Mumbai (`BOM`) and deterministically computes the cascading blast radius: affected flights, feeder trains, connecting passenger itineraries at risk under Minimum Connection Time rules, crew duty limits, and degraded infrastructure."

---

## Minute 1:45 – 3:00 | 6-Agent AI Intelligence & Deterministic Validation

**What to do:**
1. Click **Stage 4: 6-Agent AI Intelligence** (`/agent-activity`) → select `DEMO-A` → click **Run 6-Agent Pipeline**.
2. Point to the visual 6-agent timeline and the **Trigger / Analyzes / Validated By** metadata on each card.
3. Click **Stage 5: Strategy Comparison** (`/recovery-planning`) → select `DEMO-A`.

**What to say:**
> "Here is our 6-agent pipeline: Disruption Detection, Impact Analysis, Infrastructure Triage, Recovery Planning, Passenger Experience, and Dynamic Replanning.  
> Crucially, **we never let AI bypass safety rules**. Notice the badges distinguishing AI Advisory from our Deterministic Rule Engine. On the **Strategy Comparison Matrix**, every option is simulated with zero randomness and stamped `VALID`, `WARNING`, or `BLOCKED`."

*(Optional quick proof for Scenario B: mention that Scenario B `DEL` Runway Closure demonstrates `BLOCKED`/`WARNING` constraint enforcement.)*

---

## Minute 3:00 – 4:15 | Human-in-the-Loop Approval & Atomic Execution

**What to do:**
1. Click **Stage 6: Human Approval & Execution** (`/approval-workspace`).
2. Open the `DEMO-A` pending recovery plan.
3. Point out the side-by-side options, select the recommended `VALID` (or `WARNING` with checkbox acknowledgement) option, enter rationale `"Approved for BOM storm recovery"`, and click **Approve**.
4. Click **Execute Recovery Plan**.

**What to say:**
> "RESQ AI never auto-executes a recovery plan. A human controller reviews the trade-offs, acknowledges any `WARNING` constraints, records a rationale, and approves. Execution runs inside an atomic database transaction—updating bookings, services, and the immutable audit log, while blocking duplicate executions."

---

## Minute 4:15 – 5:00 | Passenger Notifications

**What to do:**
1. Click **Stage 7: Passenger Notifications & Replanning** (`/passengers`) or generate notifications from the executed plan.
2. Show prioritized passengers (VIP/special assistance/connections) and simulated notification status.

**What to say:**
> "Only *after* recovery execution succeeds can notifications be generated—preventing premature or wrong alerts. Passengers are prioritized by tier, special assistance, and connection risk, and can verify their updated journey in the self-service portal."

---

## Minute 5:00 – 6:15 | Dynamic Monitoring & Replanning (The "Wow" Moment)

**What to do:**
1. In the Demo Mode bar, switch to **Scenario C: Dynamic Disruption Change (Pune Signal Corridor)** and click **Prepare Scenario** (V1 plan is created as `PENDING_APPROVAL`).
2. Click **Inject Operational Drift (+90m / Escalate)**.
3. Go to `/disruptions` (or `/command-center`), select `DEMO-C`, and click **Run Monitoring** / **Trigger Dynamic Replan**.
4. Show **Detected Operational Changes**, **Recovery History** (V1 marked `EXPIRED`, V2 created as `PENDING_APPROVAL`), and the **Operational Event Timeline**.

**What to say:**
> "Real operations don't stand still. When conditions worsen—duration jumps by 90 minutes and severity escalates—our monitoring engine detects the drift, deduplicates the change record, expires V1 so it can never be executed, and triggers the Dynamic Replanning Agent to generate V2. And once again, V2 awaits fresh human controller approval."

---

## Minute 6:15 – 6:30 | Closing Statement

**What to say:**
> "RESQ AI delivers **intelligence with trust**: 6 specialized AI agents for speed, deterministic business rules for safety, human controller approval for accountability, and continuous dynamic replanning when reality changes. Thank you—happy to take your questions!"
