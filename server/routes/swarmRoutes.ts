import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { evaluateRoadPassability, isSpoofWithheld } from '../engine/bayesianHazard.js';
import { mergeOfflineOutbox } from '../engine/crdtSync.js';
import { commitLease } from '../engine/supplierLease.js';
import { benchmarkWarmStartScale } from '../engine/vrpOptimizer.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditEvent } from '../services/auditLedger.js';
import type { SwarmStore } from '../services/swarmCoordinator.js';
import { fetchLiveBasinWeather } from '../services/weatherService.js';

const DecisionActionSchema = z.object({
  decisionId: z.string().min(3).max(80),
  action: z.enum(['approve', 'hold', 'lock', 'override']),
  note: z.string().max(240).optional(),
});

const HazardReportSchema = z.object({
  edgeId: z.string().min(3).max(80),
  source: z.enum(['gauge', 'sar', 'vehicle_telemetry', 'verified_responder', 'crowd_sms']),
  reportedDepthCm: z.number().int().min(0).max(500),
  confidence: z.number().min(0.1).max(1.0).default(0.75),
  note: z.string().min(3).max(200),
});

const OutboxSyncSchema = z.object({
  operations: z
    .array(
      z.object({
        operationId: z.string().min(3).max(80),
        type: z.enum(['confirm_delivery', 'report_flood', 'request_help']),
        vehicleId: z.string().min(3).max(80),
        epochId: z.number().int().min(1),
        createdAt: z.string(),
        payload: z.object({
          edgeId: z.string().optional(),
          reportedDepthCm: z.number().int().min(0).max(500).optional(),
          note: z.string().max(200).optional(),
          pcmTempC: z.number().min(-20).max(50).optional(),
        }),
      })
    )
    .max(100),
});

const CommitLeaseSchema = z.object({
  leaseId: z.string().min(3).max(80),
});

export function createSwarmRouter(store: SwarmStore): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/state', (_req, res) => {
    res.json(store.getPublicState());
  });

  router.get('/db-status', (_req, res) => {
    res.json(store.getDatabaseStatus());
  });

  router.post('/db-sync', async (_req, res) => {
    const status = await store.flushMongoSync();
    res.json({ databaseStatus: status, state: store.getPublicState() });
  });

  router.get('/weather/live', async (_req, res) => {
    store.state.weather = await fetchLiveBasinWeather(store.state.weather);
    store.persist();
    res.json({ weather: store.state.weather });
  });

  router.post('/optimize', requireRole('commander', 'dispatcher'), (req, res) => {
    store.recomputeSwarmPlan();
    recordAuditEvent(store.state, {
      actor: req.principal!.displayName,
      role: req.principal!.role,
      mode: req.principal!.mode,
      standardTag: 'MCP',
      summary: `Re-ran hybrid swarm optimization (${store.state.decisions.length} feasible routes).`,
    });
    store.persist();
    res.json(store.getPublicState());
  });

  router.post(
    '/decision',
    requireRole('commander', 'dispatcher'),
    validateBody(DecisionActionSchema),
    (req, res) => {
      const { decisionId, action, note } = req.body as z.infer<typeof DecisionActionSchema>;
      const ok = store.applyDecisionAction(decisionId, action, note);
      if (!ok) {
        res.status(404).json({ error: 'Decision not found' });
        return;
      }

      recordAuditEvent(store.state, {
        actor: req.principal!.displayName,
        role: req.principal!.role,
        mode: req.principal!.mode,
        standardTag: 'EDXL-RM',
        summary: `Operator executed '${action}' on decision ${decisionId}${note ? ` (${note})` : ''}.`,
      });
      store.persist();

      res.json(store.getPublicState());
    }
  );

  router.post('/hazards/report', validateBody(HazardReportSchema), (req, res) => {
    const body = req.body as z.infer<typeof HazardReportSchema>;
    const idx = store.state.edges.findIndex((e) => e.id === body.edgeId);
    if (idx === -1) {
      res.status(404).json({ error: 'Road corridor not found' });
      return;
    }

    const updated = evaluateRoadPassability(store.state.edges[idx], {
      id: `sig-${crypto.randomUUID().slice(0, 6)}`,
      source: body.source,
      reportedDepthCm: body.reportedDepthCm,
      confidence: body.confidence,
      timestamp: new Date().toISOString(),
      note: body.note,
    });

    store.state.edges[idx] = updated;
    const withheld = isSpoofWithheld(updated);
    store.recomputeSwarmPlan();

    recordAuditEvent(store.state, {
      actor: req.principal!.displayName,
      role: req.principal!.role,
      mode: req.principal!.mode,
      standardTag: 'CAP-v1.2',
      summary: withheld
        ? `Uncorroborated crowd report on ${updated.name} held at soft caution (P=${updated.bayesianPassability}) awaiting 2nd source.`
        : `Hazard signal (${body.source}) updated ${updated.name} -> status '${updated.status}' (P=${updated.bayesianPassability}).`,
    });
    store.persist();

    res.json({
      edge: updated,
      spoofWithheld: withheld,
      state: store.getPublicState(),
    });
  });

  router.post(
    '/suppliers/commit',
    requireRole('supplier', 'commander'),
    validateBody(CommitLeaseSchema),
    (req, res) => {
      const { leaseId } = req.body as z.infer<typeof CommitLeaseSchema>;
      const result = commitLease(store.state.depots, store.state.leases, leaseId);
      if (!result.committed) {
        res.status(409).json({ error: 'Lease missing or already committed/expired' });
        return;
      }
      store.state.depots = result.depots;
      store.state.leases = result.leases;

      recordAuditEvent(store.state, {
        actor: req.principal!.displayName,
        role: req.principal!.role,
        mode: req.principal!.mode,
        standardTag: 'WHO-VAR',
        summary: `Supplier committed atomic stock lease ${leaseId} (FEFO verified).`,
      });
      store.persist();
      res.json(store.getPublicState());
    }
  );

  router.post('/sync/outbox', validateBody(OutboxSyncSchema), (req, res) => {
    const { operations } = req.body as z.infer<typeof OutboxSyncSchema>;
    const mergeStats = mergeOfflineOutbox(store.state, operations);

    for (const op of operations) {
      if (op.type === 'report_flood' && op.payload.edgeId) {
        const edgeIdx = store.state.edges.findIndex((e) => e.id === op.payload.edgeId);
        if (edgeIdx !== -1) {
          store.state.edges[edgeIdx] = evaluateRoadPassability(store.state.edges[edgeIdx], {
            id: `sig-sync-${crypto.randomUUID().slice(0, 6)}`,
            source: 'vehicle_telemetry',
            reportedDepthCm: op.payload.reportedDepthCm ?? 50,
            confidence: 0.9,
            timestamp: op.createdAt,
            note: op.payload.note ?? 'Offline tablet flood report synced via CRDT',
          });
        }
      }
    }

    if (mergeStats.mergedCount > 0) {
      store.recomputeSwarmPlan();
      recordAuditEvent(store.state, {
        actor: req.principal!.displayName,
        role: req.principal!.role,
        mode: req.principal!.mode,
        standardTag: 'CRDT',
        summary: `Merged ${mergeStats.mergedCount} offline field update(s) (${mergeStats.skippedDuplicates} duplicates, ${mergeStats.fencedConflicts} fenced).`,
      });
      store.persist();
    }

    res.json({ mergeStats, state: store.getPublicState() });
  });

  router.post('/reset', requireRole('commander', 'dispatcher'), (req, res) => {
    store.resetScenario();
    recordAuditEvent(store.state, {
      actor: req.principal!.displayName,
      role: req.principal!.role,
      mode: req.principal!.mode,
      standardTag: 'A2A',
      summary: 'Reset South Basin scenario baseline.',
    });
    store.persist();
    res.json(store.state);
  });

  router.get('/benchmark', (_req, res) => {
    const b100 = benchmarkWarmStartScale(100);
    const b500 = benchmarkWarmStartScale(500);
    res.json({ b100, b500 });
  });

  return router;
}
