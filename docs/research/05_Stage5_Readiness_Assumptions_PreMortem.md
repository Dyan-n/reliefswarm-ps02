# Stage 5: Readiness Assessment, Assumption Mapping, and Pre-Mortem Audit (PS 02)

> **Stage 5 Gate Deliverable:** Component Readiness & Assumption Table (TRL 1–9 + MLTRL 0–9 + ARL/MRL + Evidence Basis), Top 5 Riskiest Assumptions, 5-Domain Pre-Mortem Risk Register (Technical, Execution, Market/Adoption, Financial, Legal/Regulatory), Explicit Gate Verdicts (*Go / Conditional Go / Lean Experiment*), and Pre-Build Validation Experiments.  
> **Guiding Principle:** *"The number isn't the objective; the evidence behind the number is"* — explicitly closing the **TRL 4–6 integration gap** before committing full build effort [PDF Ref 17, 44, 46–48].

---

## 1. Component Readiness Table (TRL, MLTRL, & Adoption/Operational Readiness)

*Note on Dual Scales:* Classical software/infra subsystems use **TRL 1–9**; AI/ML/probabilistic subsystems use **MLTRL 0–9** (Lavin et al., 2022 [PDF Ref 17], acknowledging built-in *switchbacks* when data shifts); **ARL (1–9)** captures human/institutional adoption readiness (cost, operator trust, workflow fit) [PDF Ref 47].

| Subsystem Component | TRL / MLTRL Score | ARL Score | Proven Evidence Basis (What Is Known) | Unproven Assumption / TRL 4–6 Integration Gap | Gate Verdict |
| :--- | :---: | :---: | :--- | :--- | :---: |
| **1. Base OSM / PostGIS + Valhalla Dynamic Router** | **TRL 7** *(Core OSS proven)* | **ARL 7** | Valhalla tiled dynamic JSON costing & PostGIS `ST_Intersects` are production-proven at scale [Stage 2 S-03]. | Rural developing-region `.osm.pbf` graphs often omit `ford=yes`, `maxheight`, or rural bridge tonnage tolerances under flood loads. | **Conditional Go** *(Audit OSM tag completeness & fallback DEM elevation slope penalty)* |
| **2. Weather & Flood API Adapters (Open-Meteo, NOAA, Flood Hub, GDACS)** | **TRL 6–7** | **ARL 6** | Public JSON/JSON-LD APIs operational across 150+ countries [Stage 2 S-08]. | Upstream rate limits or regional gauge blind spots during flash floods; sub-hourly latency lag vs. flash-flood onset. | **Conditional Go** *(Cache snapshots + rate-limit backoff + graceful degradation)* |
| **3. Bayesian Multi-Source Hazard Fusion Engine** | **MLTRL 2** *(PoP math)* | **ARL 4** | TU Wien / Empirical Bayes SAR + crowd passability formulations exist in literature [Stage 2 S-24]. | **High Integration Risk:** Exact false-positive rejection & calibration weights combining noisy citizen SMS with gauge lags are unproven together! | **Lean Experiment (`LE-1`)** *(Validate on Sen1Floods11 + injected spoofed crowd traces first)* |
| **4. Sandboxed Semantic Intake Agent (LLM + CAP/EDXL)** | **MLTRL 3** | **ARL 5** | Schema-constrained LLM extraction (OptiMUS/OptiGuide patterns) proven on enterprise NLP4LP benchmarks [Stage 2 S-18]. | Untrusted multi-lingual disaster texts + prompt-injection resistance + latency under concurrent message spikes need testing. | **Lean Experiment (`LE-2`)** *(Red-team injection suite + deterministic regex fallback)* |
| **5. Warm-Start Deprivation ALNS + OR-Tools Solver** | **TRL 4 / MLTRL 3** | **ARL 5** | OR-Tools (`1–5 s` warm start) & ALNS SDVRP with Holguín-Veras deprivation proven separately [Stage 2 S-19]. | **TRL 4–6 Gap:** `500×500` Valhalla matrix I/O round-trips can exceed the 15s SLA if coupled synchronously inside ALNS destroy/repair loops! | **Lean Experiment (`LE-3`)** *(Benchmark memory-cached delta matrix + ALNS cutoffs at 100/500 nodes)* |
| **6. Supplier Discovery & Atomic Lease Agent (A2A + Saga)** | **TRL 4** | **ARL 4** | Standard distributed 2PC/Saga TTL leases and A2A/MCP specs are well defined [Stage 2 S-20]. | Real-world commercial suppliers may lack digital APIs during blackouts or reject automated split-order partial commitments. | **Conditional Go** *(Support SMS/form supplier portal bridge + TTL lease fallback)* |
| **7. Offline-First Edge Telemetry & CRDT/DTN Sync** | **TRL 4–5** | **ARL 4** | Automerge/Yjs CRDTs, Mosquitto/EMQX edge MQTT, Protobuf, and DTN patterns proven individually [Stage 2 S-11]. | **TRL 4–6 Gap:** Merging stale offline driver manifests with central warm-start routes after 4h partitions without resending stale orders. | **Lean Experiment (`LE-4`)** *(Chaos partition harness at 50–90% packet loss verifying idempotent merge)* |
| **8. Safeguard Verifier & EOC Command UI (MapLibre + Causal Cards)** | **TRL 3–4** | **ARL 3** *(Critical!)* | OptiGuide interpreter pattern + SUS ≥ 80.3 benchmark thresholds established [Stage 2 S-18, S-23]. | **Adoption Cliff:** Overwhelmed EOC dispatchers reject complex AI interfaces (`SUS < 68`) and fall back to Excel if overrides aren't instant. | **Lean Experiment (`LE-5`)** *(Clickable wireframe / tabletop cognitive walkthrough with 5+ testers targeting SUS ≥ 80)* |

---

## 2. Top 5 Riskiest Assumptions (Falsification Targets Before Full Build)

1. **Assumption `A-1` (Matrix–Solver Coupling Budget):** *We assume Valhalla incremental matrix generation + warm-start ALNS/OR-Tools re-optimization for 500 nodes completes inside `≤15.0 s`.*  
   *Falsification Risk:* If ALNS queries Valhalla per-iteration over HTTP, matrix I/O explodes to `>60 s` (TRL 4–6 gap). *Mitigation:* Pre-cache regional travel-time matrix in shared RAM and only query Valhalla for edges intersecting mutated flood polygons!
2. **Assumption `A-2` (Bayesian Spoof & Noise Resilience):** *We assume multi-source Bayesian corroboration filters out ≥95% of false crowdsourced road closures while catching ≥90% of true sudden washouts within 60 s.*  
   *Falsification Risk:* Uncalibrated priors either trust a single viral hoax (starving a town) or ignore an isolated true bridge collapse until a truck stalls.
3. **Assumption `A-3` (OSM Road Network & Vulnerability Tag Completeness):** *We assume OSM road graphs (`bridge`, `ford`, DEM elevation) suffice to infer vehicle-class passability.*  
   *Falsification Risk:* Rural disaster zones often have unmapped low-water crossings or damaged dirt tracks. *Mitigation:* Overlay SRTM/Copernicus DEM slope/depression priors + allow driver-confirmed manual edge tagging.
4. **Assumption `A-4` (Dispatcher Trust & Low-Friction Override):** *We assume EOC coordinators prefer causal AI suggestions + isochrones over spreadsheets.*  
   *Falsification Risk:* Alert fatigue or slow modal popups cause human abandonment (`SUS < 68`).
5. **Assumption `A-5` (Offline Edge Re-Merge Without Stale Dispatch):** *We assume CRDT state vectors + DTN priority bundles cleanly reconcile after multi-hour outages without creating duplicate physical truck dispatches.*  
   *Falsification Risk:* Driver B delivers an offline order that Dispatcher A already re-assigned online while partitioned. *Mitigation:* Partition-aware fencing tokens (`epoch_id` + monotonic lease state) requiring confirmation before re-assigning unacknowledged in-flight deliveries!

---

## 3. Five-Domain Pre-Mortem Audit (Backward Failure Chain Analysis)

> **Pre-Mortem Exercise:** *"It is 18 months post-launch. PS 02 failed catastrophically during a major regional flood and was decommissioned. Trace backward across all five risk domains to expose root causes, cascading failure chains, and points of no recovery."* [PDF Ref 46, 48]

| Risk Domain | Failure Scenario ("What Went Wrong?") | Backward Chain: Root Cause → Cascade → Point of No Recovery | Early Circuit Breaker & Mandatory Mitigation |
| :--- | :--- | :--- | :--- |
| **1. Technical** | **Convoy Flood Stall & Solver Timeout Gridlock:** Trucks routed onto submerged low-water crossing while 500-node re-solve hangs. | *Root Cause:* Missing OSM `ford` tag + synchronous HTTP Valhalla matrix calls inside ALNS loop → *Cascade:* River flash flood triggers 400 hazard updates simultaneously → solver hits 60s timeout, drops back to stale cached path → convoy drives into flooded culvert → *Point of No Recovery:* Physical truck disabled blocking sole arterial bypass. | **1.** Pre-cached RAM matrix + localized delta polygon patching.<br>**2.** Hard `3.5 s / 11 s` ALNS anytime cutoff returning best feasible incumbent.<br>**3.** DEM low-lying depression penalty prior + mandatory driver hazard-stop veto. |
| **2. Execution** | **Prompt-Injected / Spoofed Alert Misallocation:** Attacker or panicked rumor injects fake bridge collapse & fake high-priority demand, starving actual hospital shelter. | *Root Cause:* Unsanitized citizen SMS fed directly to LLM intake agent that overwrote solver constraints → *Cascade:* LLM shifts hard road closure + injects inflated 10,000-unit order → central solver drains regional water supply to phantom coordinates → *Point of No Recovery:* Real hospital runs out of water/insulin before manual audit detects anomaly. | **1.** Zero-trust schema isolation (`SI` outputs JSON *candidates* only, never executable solver code/constraints).<br>**2.** Bayesian corroboration requires `≥2` orthogonal sources (gauge/SAR/telemetry/verified responder) before hard edge cut.<br>**3.** EOC confirmation gate for single-node demand surges `>2x` shelter baseline. |
| **3. Market / Adoption** | **EOC "Shelfware" Abandonment:** Dispatchers ignore the platform during peak flood hour 6 and revert to WhatsApp + Excel. | *Root Cause:* Dashboard built with noisy multi-agent chat logs instead of action-first map workflows → *Cascade:* Rapid flood updates trigger 30+ re-route popups/min → alert fatigue pushes dispatcher SUS below `55` → staff disable AI auto-dispatch → *Point of No Recovery:* Split-brain manual spreadsheets diverge from system DB permanently. | **1.** Hysteresis deadband (suppress trivial `<5%` ETA re-routes unless safety/passability breached).<br>**2.** One-tap route lock & concise 3-line OptiGuide causal card.<br>**3.** Pre-build `LE-5` UI walkthrough targeting `SUS ≥ 80.3`. |
| **4. Financial** | **Runaway LLM Token & Cloud Routing API Exhaustion Mid-Disaster:** Platform throttles out (`HTTP 429`) at hour 14 of storm surge. | *Root Cause:* Unbounded multi-agent A2A conversational loops retrying failed parses against expensive frontier LLM APIs + uncached external API calls → *Cascade:* Surge of 5,000 crowd messages triggers recursive agent debate → daily token/API budget burns out in 40 minutes → *Point of No Recovery:* Intake & explanations freeze across entire regional deployment. | **1.** Deterministic CAP/EDXL/regex pre-filter handles structured feeds at `$0` LLM cost.<br>**2.** Strict per-agent token budgets & max-turn caps (`≤3` turns) with automatic degradation to local small model / rule parser.<br>**3.** Self-hosted Valhalla + Open-Meteo caching eliminate per-query SaaS routing fees. |
| **5. Legal / Regulatory** | **Cold-Chain Liability & PII Breach:** Compromised insulin batch administered after undocumented thermal excursion; shelter survivor names leaked via unencrypted LoRa broadcast. | *Root Cause:* Solver ignored passive cooler holdover degradation during detour + edge Protobuf telemetry transmitted unencrypted beneficiary details → *Cascade:* Delayed truck delivers warm insulin without WHO VAR flag + radio intercept leaks medical/shelter PII → *Point of No Recovery:* Patient harm lawsuit + emergency regulatory shutdown. | **1.** Hard `≤75%` passive PCM holdover solver ceiling + mandatory digital WHO VAR sign-off.<br>**2.** Strictly anonymized shelter/POD IDs in all edge telemetry; AES-GCM authenticated encryption on Protobuf/MQTT channels.<br>**3.** Explicit Human-in-the-Loop legal disclaimer on advisory dispatch decisions. |

---

## 4. Pre-Build Validation Experiments (`LE-1` to `LE-5` — Required Before Full Implementation)

Because 5 subsystems carry **Lean Experiment** verdicts, Phase B implementation MUST begin with a **3-to-5 day targeted Validation Spike (`LE-1` to `LE-5`)** before building full UI/service scaffolding:

1. **`LE-1` (Bayesian Flood Fusion Spike):** Test Bayesian passability estimator on **Sen1Floods11** inundation masks + synthetic spoofed crowd reports (`10–30%` adversarial noise) against OSM road graphs; pass criterion: `≥95%` spoof rejection, `≤60 s` batch update.
2. **`LE-2` (Adversarial Intake Sandbox Spike):** Run 50 malformed/prompt-injected SMS/email supplier & distress payloads against the schema-constrained LLM intake parser; pass criterion: `0` arbitrary command/constraint injections, `≥95%` F1 field extraction, `<2.5 s` p95 latency.
3. **`LE-3` (Warm-Start Matrix + ALNS Scaling Spike):** Load regional `.osm.pbf` into local Valhalla + Python/C++ ALNS/OR-Tools; verify RAM-cached delta matrix updates + Holguín-Veras deprivation solving at **100 nodes (`≤5.0 s`)** and **500 nodes (`≤15.0 s`)** with `100%` constraint validity.
4. **`LE-4` (CRDT + Fencing Token Chaos Spike):** Simulate 3 concurrent offline vehicles + central coordinator under `70%` packet loss and a 4-hour partition; verify Automerge/LWW+PN-Counter merge produces `0` double-booked deliveries and `100%` convergence.
5. **`LE-5` (EOC Operator Usability Prototype Check):** Validate interactive dashboard wireframe + causal explanation cards on 5 mock crisis dispatch tasks; pass criterion: projected/measured `SUS ≥ 80.3` and override time `≤30 s`.

---

## 5. Stage 5 Overall Gate Verdict

* **Current Verdict:** **`CONDITIONAL GO (via 5 Targeted Lean Experiments)`** [PDF Ref 46].  
* **Condition to Unlock Full Implementation:** Complete `LE-1` through `LE-5` in the initial engineering sprint, elevating all core subsystems to **TRL/MLTRL ≥ 4–5** with verified empirical bench data before full UI/service integration—explicitly eliminating the TRL 4–6 valley of death [PDF Ref 44].
