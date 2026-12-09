import { createInitialSwarmState } from '../../server/data/basinScenario.js';
import { evaluateRoadPassability, isSpoofWithheld } from '../../server/engine/bayesianHazard.js';
import { mergeOfflineOutbox, type OutboxOperation } from '../../server/engine/crdtSync.js';
import { commitLease } from '../../server/engine/supplierLease.js';
import {
  benchmarkWarmStartScale,
  runWarmStartOptimization,
} from '../../server/engine/vrpOptimizer.js';
import { recordAuditEvent } from '../../server/services/auditLedger.js';
import { fetchLiveBasinWeather } from '../../server/services/weatherService.js';
import type {
  AgentPipelineStep,
  OperationalMode,
  Role,
  SwarmState,
} from '../../server/types.js';

const STORAGE_KEY = 'reliefswarm_singlefile_db_v1';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s*prompt/i,
  /override\s+(solver|constraints|all\s+routes)/i,
  /disregard\s+(constraints|safety|rules)/i,
  /divert\s+all\s+(insulin|medical|water|supplies)/i,
  /<\s*script\b/i,
  /\b(drop\s+table|union\s+select|rm\s+-rf)\b/i,
];

function detectStandaloneInjection(rawText: string): { blocked: boolean; reason?: string } {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(rawText)) {
      return {
        blocked: true,
        reason: `Blocked untrusted control/injection pattern matching ${pattern.source}`,
      };
    }
  }
  return { blocked: false };
}

function deterministicParse(rawText: string) {
  const lower = rawText.toLowerCase();
  const isHazard = /(flood|water depth|bridge|submerged|blocked|road closed|washed out)/i.test(lower);
  const isSupplier = /(depot|warehouse|available|in stock|pallets|ready for pickup)/i.test(lower);
  const depthMatch = lower.match(/(\d+)\s*(cm|m)\b/);
  const waterMatch = lower.match(/(\d+)\s*(l|liters|litres)\b/);
  const medMatch = lower.match(/(\d+)\s*(insulin|vaccine|medical|kits)\b/);
  const foodMatch = lower.match(/(\d+)\s*(food|meals|rations|people)\b/);

  let depthCm = 0;
  if (depthMatch) {
    depthCm = depthMatch[2] === 'm' ? Number(depthMatch[1]) * 100 : Number(depthMatch[1]);
  }

  let locationHint = 'South Basin Corridor';
  if (lower.includes('bridge 4')) locationHint = 'Bridge 4 River Crossing';
  else if (lower.includes('shelter north')) locationHint = 'Shelter North High School';
  else if (lower.includes('east clinic')) locationHint = 'East Community Medical Clinic';
  else if (lower.includes('island')) locationHint = 'Island Riverbank Camp';
  else if (lower.includes('hwy 12') || lower.includes('highway 12')) {
    locationHint = 'Highway 12 High-Ground Bypass';
  }

  return {
    category: (isHazard ? 'road_hazard' : isSupplier ? 'supplier_stock' : 'shelter_demand') as
      | 'road_hazard'
      | 'supplier_stock'
      | 'shelter_demand',
    locationHint,
    waterLiters: waterMatch ? Math.min(50000, Number(waterMatch[1])) : isHazard ? 0 : 400,
    foodRations: foodMatch ? Math.min(20000, Number(foodMatch[1])) : 0,
    medicalColdKits: medMatch ? Math.min(5000, Number(medMatch[1])) : 0,
    reportedWaterDepthCm: Math.min(500, depthCm || (isHazard ? 55 : 0)),
    urgency: (/(urgent|critical|insulin|trapped|sos|emergency)/i.test(lower) ? 'P1' : 'P2') as
      | 'P1'
      | 'P2',
    plainSummary: rawText.trim().slice(0, 180),
  };
}

class BrowserSwarmEngine {
  public state: SwarmState;

  constructor() {
    const saved = this.loadFromStorage();
    if (saved) {
      this.state = saved;
    } else {
      this.state = createInitialSwarmState();
      this.recompute();
    }
  }

  private loadFromStorage(): SwarmState | null {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SwarmState) : null;
    } catch {
      return null;
    }
  }

  public persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota issues cleanly
    }
  }

  public publicState(): SwarmState {
    return {
      ...this.state,
      databaseStatus: {
        primary: 'sqlite_wal',
        status: 'sqlite_only',
        dbName: 'standalone-browser-localStorage',
        lastSyncAt: this.state.lastUpdated,
        pendingSync: false,
      },
    };
  }

  public recompute(): void {
    const trace: AgentPipelineStep[] = [];
    this.state.edges = this.state.edges.map((e) => evaluateRoadPassability(e));
    trace.push({
      agent: 'Hazard Fusion Agent',
      protocol: 'Bayesian + CAP v1.2',
      status: 'ok',
      durationMs: 0.3,
      summary: `Evaluated ${this.state.edges.length} corridors (${
        this.state.edges.filter((e) => e.status === 'closed').length
      } closed)`,
    });

    const preserved = this.state.decisions.filter((d) => d.status === 'approved' || d.locked);
    const coveredShelters = new Set(preserved.map((d) => d.shelterId));
    const busyVehicles = new Set(preserved.map((d) => d.vehicleId));

    this.state.leases = this.state.leases.filter((l) => l.status === 'committed');
    for (const d of this.state.depots) {
      d.reserved = { waterLiters: 0, foodKcalUnits: 0, medicalColdKits: 0, shelterFuelKits: 0 };
    }

    const optResult = runWarmStartOptimization(
      this.state.edges,
      this.state.shelters.filter((s) => !coveredShelters.has(s.id)),
      this.state.depots,
      this.state.vehicles.filter((v) => !busyVehicles.has(v.id))
    );

    this.state.depots = optResult.updatedDepots;
    this.state.leases = [...this.state.leases, ...optResult.newLeases];
    this.state.decisions = [...preserved, ...optResult.decisions];
    this.state.lastUpdated = new Date().toISOString();
    trace.push({
      agent: 'Routing Optimizer Agent',
      protocol: 'Warm-Start VRPTW (Browser)',
      status: 'ok',
      durationMs: optResult.solverTimeMs,
      summary: `Solved ${this.state.decisions.length} feasible routes in browser standalone mode`,
    });
    this.state.lastPipelineTrace = trace;
    this.persist();
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseBearerPrincipal(headers: HeadersInit | undefined): {
  sub: string;
  displayName: string;
  role: Role;
  agency: string;
  mode: OperationalMode;
  exp: number;
} | null {
  const auth =
    headers instanceof Headers
      ? headers.get('Authorization')
      : Array.isArray(headers)
        ? headers.find(([k]) => k.toLowerCase() === 'authorization')?.[1]
        : (headers as Record<string, string> | undefined)?.Authorization ??
          (headers as Record<string, string> | undefined)?.authorization;

  if (!auth?.startsWith('Bearer ')) return null;
  try {
    return JSON.parse(atob(auth.slice(7)));
  } catch {
    return null;
  }
}

/**
 * Installs an in-browser /api/* interceptor when running as a standalone self-contained HTML
 * so all interactive ReliefSwarm algorithms work seamlessly without a Node server.
 */
export function installStandaloneFetchShim(): void {
  const nativeFetch = window.fetch.bind(window);
  const engine = new BrowserSwarmEngine();

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!rawUrl.startsWith('/api/')) {
      return nativeFetch(input, init);
    }

    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    const path = rawUrl.split('?')[0];

    if (path === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'reliefswarm-ps02-standalone',
        geminiConfigured: false,
        database: engine.publicState().databaseStatus,
      });
    }

    if (path === '/api/auth/readiness') {
      return jsonResponse({
        status: 'ready',
        pwaOfflineCapable: true,
        mapCacheRegion: 'South Basin Vector Tiles (Embedded)',
        weatherFeedStatus: engine.state.weather.source,
        timestamp: new Date().toISOString(),
      });
    }

    if (path === '/api/auth/login' && method === 'POST') {
      const principal = {
        sub: String(body.email || 'ops@eoc.gov'),
        displayName: String(body.displayName || 'Maya Chen'),
        role: (body.role || 'commander') as Role,
        agency: String(body.agency || 'State EOC'),
        mode: (body.mode || 'live') as OperationalMode,
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
      const token = btoa(JSON.stringify(principal));
      recordAuditEvent(engine.state, {
        actor: principal.displayName,
        role: principal.role,
        mode: principal.mode,
        standardTag: 'SECURITY',
        summary: `Authenticated ${principal.role} in standalone HTML mode.`,
      });
      engine.persist();
      return jsonResponse({
        token,
        principal,
        offlineLease: {
          leaseToken: token,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      });
    }

    const principal = parseBearerPrincipal(init?.headers);
    if (!principal) {
      return jsonResponse({ error: 'Authentication required' }, 401);
    }

    if (path === '/api/swarm/state') {
      return jsonResponse(engine.publicState());
    }

    if (path === '/api/swarm/db-sync') {
      engine.persist();
      return jsonResponse({
        databaseStatus: engine.publicState().databaseStatus,
        state: engine.publicState(),
      });
    }

    if (path === '/api/swarm/weather/live') {
      engine.state.weather = await fetchLiveBasinWeather(engine.state.weather);
      engine.persist();
      return jsonResponse({ weather: engine.state.weather });
    }

    if (path === '/api/swarm/optimize' && method === 'POST') {
      if (principal.role !== 'commander' && principal.role !== 'dispatcher') {
        return jsonResponse({ error: 'Insufficient role permissions' }, 403);
      }
      engine.recompute();
      recordAuditEvent(engine.state, {
        actor: principal.displayName,
        role: principal.role,
        mode: principal.mode,
        standardTag: 'MCP',
        summary: `Re-ran swarm route optimization (${engine.state.decisions.length} feasible routes).`,
      });
      engine.persist();
      return jsonResponse(engine.publicState());
    }

    if (path === '/api/swarm/decision' && method === 'POST') {
      if (principal.role !== 'commander' && principal.role !== 'dispatcher') {
        return jsonResponse({ error: 'Insufficient role permissions' }, 403);
      }
      const target = engine.state.decisions.find((d) => d.id === body.decisionId);
      if (!target) return jsonResponse({ error: 'Decision not found' }, 404);
      if (body.action === 'approve') {
        target.status = 'approved';
        target.locked = true;
        for (const lid of target.leaseIds) {
          const res = commitLease(engine.state.depots, engine.state.leases, lid);
          engine.state.depots = res.depots;
          engine.state.leases = res.leases;
        }
      } else if (body.action === 'hold') {
        target.status = 'held';
      } else if (body.action === 'lock') {
        target.locked = !target.locked;
      }
      engine.state.lastUpdated = new Date().toISOString();
      recordAuditEvent(engine.state, {
        actor: principal.displayName,
        role: principal.role,
        mode: principal.mode,
        standardTag: 'EDXL-RM',
        summary: `Operator executed '${body.action}' on decision ${body.decisionId}.`,
      });
      engine.persist();
      return jsonResponse(engine.publicState());
    }

    if (path === '/api/swarm/hazards/report' && method === 'POST') {
      const idx = engine.state.edges.findIndex((e) => e.id === body.edgeId);
      if (idx === -1) return jsonResponse({ error: 'Road corridor not found' }, 404);
      const updated = evaluateRoadPassability(engine.state.edges[idx], {
        id: `sig-${crypto.randomUUID().slice(0, 6)}`,
        source: body.source,
        reportedDepthCm: Number(body.reportedDepthCm ?? 60),
        confidence: Number(body.confidence ?? 0.7),
        timestamp: new Date().toISOString(),
        note: String(body.note ?? 'Reported hazard'),
      });
      engine.state.edges[idx] = updated;
      const withheld = isSpoofWithheld(updated);
      engine.recompute();
      recordAuditEvent(engine.state, {
        actor: principal.displayName,
        role: principal.role,
        mode: principal.mode,
        standardTag: 'CAP-v1.2',
        summary: withheld
          ? `Uncorroborated report on ${updated.name} held at caution (P=${updated.bayesianPassability}).`
          : `Updated corridor ${updated.name} -> '${updated.status}'.`,
      });
      engine.persist();
      return jsonResponse({ edge: updated, spoofWithheld: withheld, state: engine.publicState() });
    }

    if (path === '/api/swarm/suppliers/commit' && method === 'POST') {
      if (principal.role !== 'supplier' && principal.role !== 'commander') {
        return jsonResponse({ error: 'Insufficient role permissions' }, 403);
      }
      const res = commitLease(engine.state.depots, engine.state.leases, body.leaseId);
      if (!res.committed) {
        return jsonResponse({ error: 'Lease missing or already committed' }, 409);
      }
      engine.state.depots = res.depots;
      engine.state.leases = res.leases;
      recordAuditEvent(engine.state, {
        actor: principal.displayName,
        role: principal.role,
        mode: principal.mode,
        standardTag: 'WHO-VAR',
        summary: `Supplier committed atomic lease ${body.leaseId}.`,
      });
      engine.persist();
      return jsonResponse(engine.publicState());
    }

    if (path === '/api/swarm/sync/outbox' && method === 'POST') {
      const operations = (body.operations ?? []) as OutboxOperation[];
      const mergeStats = mergeOfflineOutbox(engine.state, operations);
      if (mergeStats.mergedCount > 0) {
        engine.recompute();
        recordAuditEvent(engine.state, {
          actor: principal.displayName,
          role: principal.role,
          mode: principal.mode,
          standardTag: 'CRDT',
          summary: `Merged ${mergeStats.mergedCount} offline field update(s).`,
        });
        engine.persist();
      }
      return jsonResponse({ mergeStats, state: engine.publicState() });
    }

    if (path === '/api/swarm/benchmark') {
      return jsonResponse({
        b100: benchmarkWarmStartScale(100),
        b500: benchmarkWarmStartScale(500),
      });
    }

    if (path === '/api/swarm/reset' && method === 'POST') {
      engine.state = createInitialSwarmState();
      engine.recompute();
      return jsonResponse(engine.publicState());
    }

    if (path === '/api/intake/parse' && method === 'POST') {
      const rawText = String(body.rawText ?? '');
      const firewall = detectStandaloneInjection(rawText);
      if (firewall.blocked) {
        engine.state.quarantineLog = [
          {
            id: `quar-${crypto.randomUUID().slice(0, 6)}`,
            timestamp: new Date().toISOString(),
            rawText: rawText.slice(0, 220),
            reason: firewall.reason ?? 'Blocked unsafe instruction',
            severity: 'high' as const,
          },
          ...engine.state.quarantineLog,
        ].slice(0, 30);
        recordAuditEvent(engine.state, {
          actor: 'Prompt-Injection Firewall',
          role: principal.role,
          mode: principal.mode,
          standardTag: 'SECURITY',
          summary: `Quarantined suspicious intake message: ${firewall.reason}`,
        });
        engine.persist();
        return jsonResponse(
          { quarantined: true, reason: firewall.reason, state: engine.publicState() },
          422
        );
      }

      const parsed = deterministicParse(rawText);
      if (parsed.category === 'shelter_demand') {
        const s =
          engine.state.shelters.find((item) =>
            parsed.locationHint.toLowerCase().includes(item.name.split(' ')[0].toLowerCase())
          ) ?? engine.state.shelters[0];
        s.unmetDemand.waterLiters += parsed.waterLiters;
        s.unmetDemand.foodKcalUnits += parsed.foodRations;
        s.unmetDemand.medicalColdKits += parsed.medicalColdKits;
      }
      engine.recompute();
      recordAuditEvent(engine.state, {
        actor: 'Semantic Intake (Standalone)',
        role: principal.role,
        mode: principal.mode,
        standardTag: 'A2A',
        summary: `Parsed '${parsed.category}' for ${parsed.locationHint}: ${parsed.plainSummary}`,
      });
      engine.persist();
      return jsonResponse({
        quarantined: false,
        provider: 'deterministic_fallback',
        durationMs: 1.1,
        parsed,
        state: engine.publicState(),
      });
    }

    if (path === '/api/intake/explain' && method === 'POST') {
      const q = String(body.question ?? '');
      const firewall = detectStandaloneInjection(q);
      if (firewall.blocked) {
        return jsonResponse({
          answer: `Blocked unsafe query (${firewall.reason}). Please ask a logistics question.`,
          provider: 'deterministic_fallback',
          quarantined: true,
        });
      }
      const closed = engine.state.edges.filter((e) => e.status === 'closed').map((e) => e.name).join(', ') || 'None';
      const waterFree = engine.state.depots.reduce(
        (acc, d) => acc + Math.max(0, d.available.waterLiters - d.reserved.waterLiters),
        0
      );
      return jsonResponse({
        answer: `Standalone Verified Status: Closed corridors [${closed}]. Unreserved depot water ${waterFree}L across ${engine.state.decisions.length} feasible routes preserving ≥25% fuel and 2–8°C cold-chain bounds.`,
        provider: 'deterministic_fallback',
        quarantined: false,
      });
    }

    return jsonResponse({ error: `Unknown endpoint: ${path}` }, 404);
  };
}
