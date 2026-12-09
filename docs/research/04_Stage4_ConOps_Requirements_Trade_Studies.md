# Stage 4: Solution Objectives, Concept of Operations, and Trade Studies (PS 02)

> **Stage 4 Gate Deliverable:** DSRM Activity 2 Objectives, Lifecycle Stakeholder NGOs & MOEs, Baseline Concept of Operations (ConOps), Hierarchical Functional/Performance/Interface Requirements (`FR-01..14`, `PR-01..10`, `IR-01..08`), Pre-Phase A Descope Options & Phase A Trade Studies, Explicit NASA-Adapted Resource Margins, and Internal MCR/SRR Requirements Freeze.  
> **Methodology Anchor:** DSRM Activity 2 + NASA Systems Engineering Handbook (SP-2016-6105 Rev2: Pre-Phase A & Phase A) [PDF Ref 1, 2, 4, 9, 31].

---

## 1. Objectives of a Solution (DSRM Activity 2)

Inferred rationally from Stage 1's CASRAI problem definition, Stage 2's empirical benchmarks, and Stage 3's Design Propositions (`DP-1` to `DP-6`) [PDF Ref 4]:

### 1.1 Quantitative Objectives (Outperforming Stage 2 Baselines)

| Obj ID | Target Metric | Baseline Comparator (Stage 2) | PS 02 Target Objective (Phase A Freeze) |
| :--- | :--- | :--- | :--- |
| **QO-1** | **Hard Constraint Feasibility Rate** (capacity, time window, fuel/range, cold chain, passability) | Pure LLM planners (`<100%` due to long-context/matrix errors [OptiMUS 2024]) | **`100%`** deterministic feasibility via OR solver decoupling (`0` invalid dispatches) |
| **QO-2** | **Dynamic Re-Routing Convergence Latency** (including distance matrix update + warm-start solve) | Manual ArcGIS/LESS dispatch (`15–120+ min`); cold 500-node OR-Tools (`10–45 s`) | **`≤ 5.0 s`** (`100 nodes`) and **`≤ 15.0 s`** (`500 nodes`) incl. memory-cached matrix delta |
| **QO-3** | **Composite Social Cost (Logistics + Holguín-Veras Deprivation Cost)** | Static shortest-path / commercial cost / FCFS dispatch | **`≥ 20%` reduction** in total social deprivation + logistics cost (`< 5%` optimality gap vs. hindsight oracle) |
| **QO-4** | **Hazard-to-Graph Edge Propagation Latency** | Multi-hour GIS shapefile turnaround [WFP/ArcGIS audit] | **`≤ 60 s`** from verified CAP/Flood Hub/telemetry trigger to dynamic router edge weight update |
| **QO-5** | **Supplier Double-Booking / Stock Race Rate** | Uncoordinated spreadsheets & async phone manifests | **`0.0%`** double-committed pallets via two-phase TTL lease reservation |
| **QO-6** | **Cold-Chain Thermal Excursion Rate** (`+2°C to +8°C` WHO PQS transit window) | Unmonitored mixed cargo routing | **`0.0%`** planned routes exceeding `75%` of passive PCM thermal holdover margin |
| **QO-7** | **Disconnected State Convergence & Conflict Rate** | Cloud-only SaaS crashes / split-brain conflicts under outages | **`100%`** eventual CRDT convergence with **`0`** silent data drops across `50–90%` packet loss |
| **QO-8** | **Operator Usability & Cognitive Trust** (System Usability Scale — SUS) | Average legacy enterprise UI (`68` benchmark = marginal/dangerous under crisis stress) | **`SUS ≥ 80.3`** (Top-10% Grade A) and **`≤ 30 s`** dispatcher override/approval time |

### 1.2 Qualitative Objectives (Addressing Unsupported Capabilities)
* **QL-1 (Semantic Multi-Agency Ingestion):** Autonomously normalize unstructured SMS/social/supplier texts alongside formal OASIS CAP v1.2 / EDXL-RM feeds without manual re-keying.
* **QL-2 (Anti-Spoofing Hazard Corroboration):** Fuse heterogeneous sensor, satellite, gauge, and crowd signals probabilistically so single noisy or adversarial reports cannot sever critical arterial corridors.
* **QL-3 (Multi-Modal Continuity):** Seamlessly chain trucks, high-clearance 4x4s, boats, and UAV relays across staging points when floods sever direct road links.
* **QL-4 (Human-in-the-Loop Causal Auditability):** Surface clear natural-language causal justifications (*what triggered a re-route, deprivation delta, and alternative trade-offs*) paired with deterministic override locks.

---

## 2. Lifecycle Stakeholders, NGOs, and Measures of Effectiveness (MOEs)

| Lifecycle Stakeholder | Needs, Goals, and Objectives (NGOs) | Primary Measures of Effectiveness (MOEs) |
| :--- | :--- | :--- |
| **Affected Shelters & PODs (Beneficiaries)** | Timely, equitable receipt of potable water (`≥15 L/p/day`), calories (`≥2,100 kcal/p/day`), & `2–8°C` medicine without remote-zone neglect. | Max deprivation duration ($\delta_{\max}$); Sphere demand coverage ratio (`%`); Gini/minimax equity across shelters. |
| **EOC Incident Commanders & Dispatchers** | Live operational clarity (reachability isochrones, verified stock), trustworthy automated dispatch suggestions, and fast manual override. | `SUS ≥ 80.3`; Mean Time to Dispatch (`MTTD`); Override acceptance/rejection latency (`≤30 s`). |
| **Regional Suppliers & Cold-Chain Depots** | Rapid automated matching without chaotic phone overload, zero double-booked pallets, and clean handoff receipts (EDXL-RM / VAR). | Inventory reservation atomicity (`0` double-bookings); FEFO spoilage minimization (`%` expired/excursion). |
| **Field Fleet Drivers & Boat/UAV Operators** | Safe, flood-verified passable routes matching exact vehicle clearance/fuel limits, plus offline turn-by-turn resilience in dead zones. | Flood-stall incidents (`0`); fuel-out incidents (`0`); offline route cache & DTN sync recovery (`100%`). |
| **Met/Hydro & GIS Data Stewards** | Seamless ingestion of Open-Meteo/NOAA/Flood Hub/GDACS/OSM layers without crashing upstream APIs or corrupting canonical maps. | API rate-limit compliance (`0` unhandled throttling outages); hazard refresh freshness (`≤60 s`). |
| **Safety, Security & Audit Officers** | Zero prompt-injection hijack via external texts, full cryptographic audit trails of every dispatch & override, and PII protection. | Unsanitized external command executions (`0`); `100%` signed audit logs for A2A/EDXL-RM orders. |

---

## 3. Baseline Concept of Operations (ConOps) — Diagnostic Operational Architecture

Building the ConOps early acts as NASA's diagnostic check for spotting missing or conflicting interfaces [PDF Ref 2].

### 3.1 Five Operational Modes (`Phase 0` to `Phase 4`)

* **Mode 0 — Preparedness & Graph Calibration (Baseline):** System continuously syncs regional `.osm.pbf` road attributes (`bridge`, `ford`, `maxheight`, DEM elevation), registers supplier catalogs via A2A Agent Cards, and runs baseline Sphere shelter profiles.
* **Mode 1 — Early Warning & Pre-Positioning (`T - 48h to T = 0`):** Open-Meteo, NOAA NWS, Google Flood Hub, or OASIS CAP alerts cross threshold → **Hazard Intelligence Agent** computes pre-inundation risk polygons → **Procurement & Allocation Swarm** places soft pre-positioning reservations at high-ground staging hubs (`FOBs`).
* **Mode 2 — Acute Disruption & Autonomous Swarm Dispatch (`0–72h`):**
  1. Shelter distress / EDXL-RM requests + unstructured supplier updates enter the **Semantic Intake Agent** (sandboxed against prompt injection) and emit schema-validated JSON demands/stock.
  2. **Hazard Fusion Agent** fuses river gauges, SAR masks, vehicle GPS traversals, and crowd reports via Bayesian updating into road-edge passability $P(\text{passable}_{e,v,t})$ and pushes dynamic JSON costing updates to **Valhalla**.
  3. **Supplier & Inventory Agents** execute two-phase TTL split-order leases across regional depots (enforcing FEFO & cold-chain holdover bounds).
  4. **Routing & Swarm Coordinator Agent** triggers warm-start **ALNS / OR-Tools** via MCP to minimize Composite Social Cost (Logistics + Deprivation + Risk), supporting split deliveries, fuel stops, and Truck → Boat/UAV staging transfers.
  5. **Safeguard & Explainability Agent** verifies `100%` constraint satisfaction and streams route bundles + isochrone deltas + human explanation cards to the EOC dashboard; dispatcher approves or applies one-tap lock/override.
* **Mode 3 — Disconnected / Blackout Fallback (`>50–90%` Telecom Loss):** Field edge tablets detect uplink loss → switch to local SQLite/CRDT replicas + compact Protobuf telemetry via opportunistic MQTT / DTN store-and-forward (LTE bursts, satlink, or LoRa/Meshtastic relays). Local cached safety polygons prevent driving onto known flooded edges; upon reconnection, CRDT state vectors converge conflict-free and trigger a delta warm-start re-solve.
* **Mode 4 — Stabilization & Post-Incident Audit:** Reconcile delivered manifests (WHO VAR logs, Sphere coverage ledger), release expired supplier leases, export replayable incident telemetry for after-action benchmarking.

### 3.2 End-to-End Swarm Architecture & Dynamic Re-Routing Sequence

```mermaid
flowchart LR
    subgraph External["External Feeds (Untrusted & Trusted)"]
        W["Weather / Hydro APIs (Open-Meteo, NOAA, Flood Hub, GDACS)"]
        C["CAP v1.2 / EDXL-RM / Crowd & Supplier Texts"]
        V["Fleet GPS, Fuel & Cold-Chain Sensors"]
    end

    subgraph Perception["Layer 1: Semantic & Bayesian Hazard Perception"]
        SI["Semantic Intake Agent (Schema-Constrained LLM Sandbox)"]
        HF["Bayesian Hazard Fusion Agent (SAR + Gauge + Crowd Corroboration)"]
        VR["Valhalla Dynamic Router + PostGIS (OSM + DEM + Vehicle Depth Rules)"]
    end

    subgraph Swarm["Layer 2: A2A / MCP Hybrid Swarm Core"]
        SC["Swarm Coordinator Agent (A2A Task Lifecycle + Conflict Arbitration)"]
        SA["Supplier & Inventory Agents (Two-Phase TTL Lease + FEFO Cold Chain)"]
        OA["Deterministic OR Solver Engine via MCP (Warm-Start ALNS + OR-Tools VRPTW)"]
        SG["Safeguard & Causal Explainer (OptiGuide Verifier + Prompt-Injection Guard)"]
    end

    subgraph EdgeUI["Layer 3: EOC Command & Offline Edge"]
        UI["EOC MapLibre Dashboard (Isochrones + One-Tap Human Override)"]
        ED["Vehicle / FOB Edge Nodes (CRDT + Priority DTN + MQTT/Protobuf)"]
    end

    W --> HF
    C --> SI
    V --> HF
    V --> ED
    SI -->|"Validated JSON (Zero Direct Solver Exec)"| SC
    HF -->|"Passability Probabilities & Cuts"| VR
    VR -->|"Travel Time & Risk Matrix"| OA
    SC <-->|"A2A Agent Cards / Bids"| SA
    SC -->|"MCP Solver Call"| OA
    OA -->|"Feasible Routes & Social Cost"| SG
    SG -->|"Verified Plan + Causal Why"| UI
    UI -->|"Operator Approval / Lock"| SC
    SC <-->|"CRDT Sync / DTN Bundles"| ED
```

*(ConOps Diagnostic Catch: Drawing this ConOps immediately surfaced a potential conflict—if `SI` [Semantic Intake] could directly mutate `OA` [OR Solver] constraints or `VR` [Router] closures from unverified text, a prompt injection or false rumor could hijack routes! Hence `HF` [Bayesian corroboration] and `SG` [Safeguard verifier] were introduced as mandatory structural isolation boundaries.)*

---

## 4. Hierarchical Systems Engineering Requirements Specification (Solution-Agnostic Functional Core)

### 4.1 Functional Requirements (`FR-01` to `FR-14`)

| Req ID | Requirement Statement | Parent Trace |
| :--- | :--- | :--- |
| **FR-01** | The system shall continuously ingest real-time meteorological, hydrological flood-forecast, and formal emergency alert feeds and normalize them into a canonical spatial-temporal hazard representation. | `RQ2`, `SP-1` |
| **FR-02** | The system shall ingest unstructured distress messages, crowdsourced hazard reports, and heterogeneous supplier stock updates and extract strictly schema-validated demand, stock, and hazard candidates without permitting raw external text to execute control commands. | `RQ1`, `SP-2`, `SP-4` |
| **FR-03** | The system shall compute per-segment, vehicle-class-specific road passability probabilities by fusing multi-source sensor, hydrological, terrain/DEM, vehicle telemetry, and crowdsourced evidence, distinguishing soft traversal penalties from corroborated hard closures. | `RQ2`, `SP-1` |
| **FR-04** | The system shall maintain a live spatial reachability model capable of generating time-distance isochrones and identifying cut-off shelters requiring alternate corridors or multi-modal relays. | `RQ2`, `RQ5`, `SP-1` |
| **FR-05** | The system shall discover available regional suppliers matching required relief categories (water, medical/cold-chain, food, shelter/fuel) and support split-order sourcing across multiple suppliers when single-depot stock is insufficient. | `RQ3`, `SP-2` |
| **FR-06** | The system shall enforce atomic, conflict-free inventory reservation via time-bounded leases with rollback/release semantics across concurrent order allocations. | `RQ1`, `RQ4`, `SP-2` |
| **FR-07** | The system shall optimize vehicle dispatch and multi-stop delivery schedules by minimizing a composite welfare objective combining transportation/hazard risk costs with non-linear commodity-specific deprivation costs weighted by population vulnerability. | `RQ3`, `SP-3` |
| **FR-08** | The system shall enforce all hard operational constraints—including vehicle weight/volume capacity, fuel/battery endurance with refueling stops, driver shift durations, time windows, split deliveries, and `+2°C to +8°C` cold-chain thermal holdover limits (FEFO)—within a deterministic optimization verifier. | `RQ1`, `RQ3`, `SP-3` |
| **FR-09** | The system shall support multi-modal transfer routing (ground truck → high-clearance 4x4, watercraft, or UAV staging transfer nodes) whenever road segments to a shelter become 100% impassable. | `RQ3`, `SP-3` |
| **FR-10** | The system shall coordinate specialized autonomous roles (hazard perception, supplier matching, routing optimization, fleet execution, safeguard auditing) via asynchronous task state machines and decentralized fallback bidding during partial partitioning. | `RQ1`, `RQ4`, `SP-4` |
| **FR-11** | The system shall continuously ingest real-time vehicle GPS, fuel/SoC, cargo manifest, and cold-chain logger telemetry, automatically triggering incremental warm-start re-optimization upon route severing, new urgent demand, or vehicle breakdown. | `RQ2`, `RQ3`, `SP-3` |
| **FR-12** | The system shall operate offline-first at vehicle and Forward Operating Base (FOB) edge nodes by buffering priority-ranked telemetry/manifests locally and converging distributed updates conflict-free upon intermittent link restoration. | `RQ4`, `SP-5` |
| **FR-13** | The system shall generate human-readable causal explanations for every automated dispatch, re-route, or supplier reallocation, displaying triggering events and quantified deprivation/ETA trade-offs. | `RQ5`, `SP-6` |
| **FR-14** | The system shall provide human dispatchers one-tap authority to approve, lock routes/vehicles, inject ad-hoc priority weights, or abort automated allocations with immutable audit logging. | `RQ5`, `SP-6` |

### 4.2 Performance Requirements (`PR-01` to `PR-10`)

| Req ID | Measurable Performance Specification | Verification Threshold | Parent Trace |
| :--- | :--- | :--- | :--- |
| **PR-01** | **Hard Constraint Feasibility Rate:** Percentage of solver/swarm outputs passing independent constraint verification. | **`100.0%`** (0 infeasible dispatches) | `FR-08`, `QO-1` |
| **PR-02** | **Dynamic Re-Optimization Latency (100 Nodes):** End-to-end warm-start re-solve + delta matrix fetch time. | **`≤ 5.0 s`** (`p95`) | `FR-11`, `QO-2` |
| **PR-03** | **Dynamic Re-Optimization Latency (500 Nodes):** End-to-end warm-start re-solve + cached matrix update time. | **`≤ 15.0 s`** (`p95`) | `FR-11`, `QO-2` |
| **PR-04** | **Hazard-to-Router Propagation Latency:** Elapsed time from verified hazard feed update to updated dynamic router graph weights. | **`≤ 60.0 s`** (`p95`) | `FR-01`, `FR-03`, `QO-4` |
| **PR-05** | **Welfare Social Cost Improvement:** Total Social Cost (Logistics + Deprivation) reduction vs. shortest-distance/FCFS & static baselines. | **`≥ 20.0%`** improvement (`<5%` gap vs. oracle) | `FR-07`, `QO-3` |
| **PR-06** | **Atomic Stock Contention Integrity:** Double-booked inventory rate across concurrent multi-agent order surges. | **`0.0%`** double allocations | `FR-06`, `QO-5` |
| **PR-07** | **False-Positive Road Closure Rejection:** Rejection rate of single uncorroborated/spoofed crowd road-block reports on arterial corridors. | **`≥ 95.0%`** withheld from hard cuts until corroborated | `FR-03`, `QL-2` |
| **PR-08** | **Offline Edge Convergence:** State sync convergence completeness after simulated `50–90%` packet loss / 4-hour partition. | **`100%`** eventual convergence, **`0`** lost Priority-1 SOS/manifest deltas | `FR-12`, `QO-7` |
| **PR-09** | **Cold-Chain Compliance:** Percentage of `+2°C–8°C` allocations dispatched within `≤75%` of container thermal holdover rating. | **`100%`** planned compliance (`0%` planned excursion) | `FR-08`, `QO-6` |
| **PR-10** | **Operator Usability & Override Responsiveness:** System Usability Scale (SUS) and mean dispatcher approval/override time. | **`SUS ≥ 80.3`**; override latency **`≤ 30 s`** | `FR-13`, `FR-14`, `QO-8` |

### 4.3 Interface Requirements (`IR-01` to `IR-08`)

| Req ID | External / Internal Interface Specification | Protocol / Schema Standard | Parent Trace |
| :--- | :--- | :--- | :--- |
| **IR-01** | **Emergency Alert & Resource Interoperability:** Ingest/emit standardized warnings and inter-agency resource requests. | **OASIS CAP v1.2** & **EDXL-RM** (XML/JSON) | `FR-01`, `QL-1` |
| **IR-02** | **Meteorological & Hydrological Hazard Feeds:** Non-blocking adapters with backoff caching for forecast & flood polygons. | **Open-Meteo Flood JSON API**, **NOAA NWS GeoJSON/JSON-LD**, **Google Flood Hub**, **GDACS** | `FR-01`, `FR-03` |
| **IR-03** | **Geospatial Road Network & Elevation Store:** Dynamic edge costing & spatial intersection queries. | **OpenStreetMap (`.osm.pbf`)**, **PostGIS**, **Valhalla Dynamic JSON Costing API** | `FR-03`, `FR-04` |
| **IR-04** | **Horizontal Agent-to-Agent Coordination:** Discovery, capability advertisement, and asynchronous multi-turn task negotiation. | **Linux Foundation A2A Protocol** (Agent Cards + Task Lifecycle) & **CNP Auction Fallback** | `FR-05`, `FR-10` |
| **IR-05** | **Vertical Agent-to-Tool Execution:** Strict schema-enforced binding between reasoning agents and deterministic solvers/DBs. | **Model Context Protocol (MCP)** (`tools/list`, `tools/call` JSON-Schema) | `FR-06`, `FR-08` |
| **IR-06** | **Edge Vehicle & Telemetry Transport:** Compact, bandwidth-constrained pub/sub & opportunistic store-and-forward bundles. | **MQTT + Protocol Buffers (Protobuf)** over TLS/WebSockets + **CRDT** (`Automerge/LWW+PN-Counter`) + **DTN Priority Queue** (LoRa/Meshtastic compatible frame limit) | `FR-11`, `FR-12` |
| **IR-07** | **Supply & Cold-Chain Data Schemas:** Standardized item taxonomy, batch expiry, and thermal arrival logs. | **Sphere / WHO VAR** attributes + **GS1-compatible** lot/expiry metadata | `FR-05`, `FR-08` |
| **IR-08** | **Command Center Visualization Interface:** Live map tiles, flood overlays, isochrones, causal cards, and override controls. | **MapLibre GL JS** + **WebSockets/SSE** + REST API | `FR-04`, `FR-13`, `FR-14` |

---

## 5. Pre-Phase A Concept Spectrum, Descope Options & Phase A Trade Studies

Resisting premature commitment to our first architectural idea [PDF Ref 1], we evaluate **four distinct candidate system architectures** plus three subsystem trade studies.

### 5.1 Trade Study 1: Overall Swarm & Optimization Architecture (Weights Sum = 100%)

| Evaluation Criterion | Weight | Arch A: Pure LLM Multi-Agent Swarm (Prompt/CoT only) | Arch B: Centralized Monolithic MILP (No Agents) | Arch C: Pure Decentralized MARL + CNP Auctions (No LLM) | **Arch D: Hybrid Neuro-Symbolic Swarm (LLM Intake/A2A + Deterministic OR via MCP + Edge CRDT)** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Hard Constraint Feasibility (`100%`)** | **25%** | 2/10 *(Hallucinates VRP/fuel math)* | 10/10 *(Exact math)* | 8/10 *(Action-masking needed)* | **10/10** *(Solver enforces hard constraints)* |
| **Dynamic Re-Route Speed (`≤5–15 s`)** | **20%** | 3/10 *(Multi-turn LLM loop lag)* | 5/10 *(Exact MILP slow >100 nodes)* | 9/10 *(Fast forward pass)* | **9/10** *(Warm-start ALNS/OR-Tools)* |
| **Semantic & Multi-Agency Autonomy** | **20%** | 9/10 *(Handles messy text)* | 1/10 *(Needs manual ETL)* | 2/10 *(Blind to messy text/CAP)* | **9/10** *(Sandboxed LLM + A2A/CAP)* |
| **Disconnected Blackout Resilience** | **20%** | 1/10 *(Cloud API fails offline)* | 2/10 *(Central server SPoF)* | 8/10 *(Mesh-friendly)* | **9/10** *(Edge CRDT/DTN + local CNP fallback)* |
| **Human Explainability & Governance** | **15%** | 6/10 *(Fluent but ungrounded CoT)* | 3/10 *(Opaque math duals)* | 3/10 *(Black-box RL policy)* | **9/10** *(OptiGuide causal + verified delta)* |
| **Weighted Score (Max 10.0)** | **100%** | **4.00 / 10 (REJECT)** | **4.55 / 10 (REJECT)** | **6.25 / 10 (REJECT)** | **9.25 / 10 (SELECTED BASELINE)** |

### 5.2 Subsystem Trade Studies (Routing, Solver, & Edge Sync)

1. **Trade Study 2 — Dynamic Road Graph Engine:**  
   * *Options:* `OSRM (CH)` vs. `OSRM (MLD)` vs. `GraphHopper` vs. **`Valhalla Dynamic Costing`**.  
   * *Decision:* **Valhalla** selected because Contraction Hierarchies (`OSRM CH`) require slow offline graph rebuilds whenever flood edges mutate, whereas Valhalla's tiled hierarchy and runtime JSON costing apply live segment blocklists, speed multipliers, and vehicle height/depth penalties per request in milliseconds [Stage 2 Search S-03].
2. **Trade Study 3 — Dynamic VRPTW Optimization Core:**  
   * *Options:* `Exact MILP (HiGHS/Gurobi)` vs. `VROOM` vs. `Pure OR-Tools GLS` vs. **`Warm-Start Hybrid ALNS + OR-Tools Routing`**.  
   * *Decision:* **Warm-Start Hybrid (OR-Tools / Custom ALNS with memory-cached distance matrix)** selected. Exact MILP cannot reliably finish 500-node dynamic split-delivery VRPs inside `15 s`. VROOM is ultra-fast (`0.1–0.8 s` @ 100 nodes) for standard CVRPTW, whereas custom **ALNS + OR-Tools** natively embeds non-linear exponential Holguín-Veras deprivation costs, fuel-refuel loops, cold-chain holdover ceilings, and warm-start active-route freezing (`1–3 s` dynamic re-opt). *(We retain **VROOM** as a fast fallback/benchmark baseline!)*
3. **Trade Study 4 — Agent & Edge Resilience Protocol:**  
   * *Options:* `Monolithic Cloud LangGraph + REST Polling` vs. **`A2A + MCP + Saga Leases + Edge MQTT/Protobuf/CRDT`**.  
   * *Decision:* Cloud-only polling fails under `50–90%` outages (`IR-06`/`FR-12`). Decoupling vertical tool execution (**MCP**) from horizontal peer task states (**A2A**) and backing vehicle/FOB nodes with **CRDT + priority DTN** yields resilience across both cloud-connected and edge-partitioned modes.

### 5.3 Pre-Phase A Descope Options (Phased Build Discipline)

* **v1 Frozen Core MVP (Phase B Target):** Complete Hybrid Neuro-Symbolic Swarm for Flood + Road Disruption (`100–500` nodes), Valhalla dynamic costing, Warm-start ALNS/OR-Tools with Deprivation Cost + Fuel + Cold Chain, Two-Phase Supplier Lease, Bayesian Hazard Corroboration, A2A/MCP agents, EOC MapLibre UI, and simulated CRDT/DTN blackout partition harness.
* **v1.5 Descope-Ready Extension (Non-blocking):** Live UAV MAVLink/boat telemetry hardware drivers (abstracted in v1 as multi-modal staging transfer time/capacity nodes) & physical LoRa/Meshtastic USB serial bridge (abstracted in v1 via Protobuf frame serializer + packet-loss/bandwidth emulator).
* **v2 Future Scope:** Financial settlement, customs clearance, multi-month reconstruction.

---

## 6. Explicit Resource Margins (NASA SE Guideline Adaptation)

Adapting NASA SP-2016-6105 Rev2 margins (**`≥30%` end of Pre-Phase A → `≥25%` Phase A → `≥20%` Phase B → `≥15%` Phase C**) [PDF Ref 31] to software/AI/logistics sizing prevents late-stage descoping:

| Resource / Budget Domain | Nominal Estimated Load (500-Node Surge) | Phase A Design Allocation (`≥25%` Target) | Tapered Phase B / C Floor (`≥20%` / `≥15%`) | Margin Enforcement Guardrail |
| :--- | :--- | :--- | :--- | :--- |
| **Dynamic Re-Solve Time (100 nodes)** | `~2.5 s` warm-start ALNS + cached delta | **`5.0 s` hard SLA** (`50.0%` headroom) | `≥20%` Phase B / `≥15%` Phase C | Hard solver cutoff at `3.5 s` returning best incumbent feasible plan (`PR-02`) |
| **Dynamic Re-Solve Time (500 nodes)** | `~9.5 s` warm-start ALNS + in-memory matrix | **`15.0 s` hard SLA** (`36.7%` margin) | `≥20%` Phase B / `≥15%` Phase C | Matrix pre-cached incrementally in RAM; degrade gracefully to neighborhood repair |
| **LLM API Token & Latency Budget** | `~2.8 s` structured schema | **`≤ 4.0 s` intake SLA (`30.0%` margin)** | `≥20%` Phase B / `≥15%` Phase C | Circuit breaker falls back to deterministic regex/CAP XML parser if LLM quota throttles |
| **Vehicle Fuel / EV Range Margin** | Point-to-point trip distance | **`≥ 25.0%` unallocated fuel/SoC reserve** | `≥20%` Phase B / `≥15%` Phase C | Hard solver constraint forbids routes exhausting `<25%` tank due to flood detours |
| **Cold-Chain Thermal Holdover Margin** | Expected transit duration | **`≥ 25.0%` PCM holdover buffer** (`transit ≤ 75%`) | `≥20%` Phase B / `≥15%` Phase C | Re-route or transfer to powered/iced FOB automatically at `75%` elapsed window |
| **PostGIS / Valhalla / Solver RAM** | `~4.8 GB` regional OSM tiles + matrix cache | **`8.0 GB` baseline node budget** (`40.0%` margin) | `≥20%` Phase B / `≥15%` Phase C | Regional geofenced `.osm.pbf` tiling (state/province level) |

---

## 7. Stage 4 Gate Deliverable: Internal MCR / SRR Requirements Freeze Checklist

| MCR / SRR Review Gate Check | Verification Evidence | Gate Status |
| :--- | :--- | :---: |
| Are all Stage 4 Functional Requirements solution-agnostic prior to trade studies? | `FR-01`–`FR-14` specify *what* capabilities without prescribing vendors; `Arch D` selected via Trade Studies 1–4. | **PASS** |
| Is there bi-directional traceability from Stage 1 RQs (`RQ1..5`) → ConOps → `FR/PR/IR`? | Every `FR/PR/IR` maps explicitly to `RQ1..5` and Stage 1 `SP-1..6`. | **PASS** |
| Were early ConOps interface conflicts resolved? | Yes: isolated raw untrusted text (`SI`) behind schema validation + Bayesian corroboration (`HF`) + safeguard check (`SG`). | **PASS** |
| Are explicit resource margins `≥25%` (Phase A) defined across time, compute, fuel, and cold chain? | All 6 critical budgets hold `30%–50%` headroom above nominal loads. | **PASS** |
| **MCR / SRR Disposition:** | **v1 Specification BASELINED & FROZEN** — Ready for Stage 5 Readiness & Pre-Mortem Audit. | **FROZEN** |
