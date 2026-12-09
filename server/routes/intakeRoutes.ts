import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { evaluateRoadPassability } from '../engine/bayesianHazard.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditEvent } from '../services/auditLedger.js';
import { answerWhatIfQuery, parseEmergencyMessage } from '../services/geminiService.js';
import type { SwarmStore } from '../services/swarmCoordinator.js';

const ParseMessageSchema = z.object({
  rawText: z.string().min(5).max(1200),
});

const WhatIfSchema = z.object({
  question: z.string().min(3).max(500),
});

export function createIntakeRouter(store: SwarmStore): Router {
  const router = Router();
  router.use(requireAuth);

  /**
   * Semantic Intake Agent (Google Gemini + Prompt-Injection Firewall).
   */
  router.post(
    '/parse',
    requireRole('commander', 'dispatcher', 'driver', 'supplier'),
    validateBody(ParseMessageSchema),
    async (req, res) => {
    const { rawText } = req.body as z.infer<typeof ParseMessageSchema>;
    const result = await parseEmergencyMessage(rawText);

    if (result.quarantined) {
      store.state.quarantineLog = [
        {
          id: `quar-${crypto.randomUUID().slice(0, 6)}`,
          timestamp: new Date().toISOString(),
          rawText: rawText.slice(0, 220),
          reason: result.quarantineReason ?? 'Blocked unsafe instruction',
          severity: 'high' as const,
        },
        ...store.state.quarantineLog,
      ].slice(0, 30);

      recordAuditEvent(store.state, {
        actor: 'Prompt-Injection Firewall',
        role: req.principal!.role,
        mode: req.principal!.mode,
        standardTag: 'SECURITY',
        summary: `Quarantined suspicious intake message: ${result.quarantineReason}`,
      });
      store.persist();

      res.status(422).json({
        quarantined: true,
        reason: result.quarantineReason,
        state: store.getPublicState(),
      });
      return;
    }

    const parsed = result.parsed!;
    if (parsed.category === 'road_hazard') {
      const targetEdge =
        store.state.edges.find((e) =>
          parsed.locationHint.toLowerCase().includes(e.name.split(' ')[0].toLowerCase())
        ) ?? store.state.edges[1];

      const edgeIdx = store.state.edges.findIndex((e) => e.id === targetEdge.id);
      if (edgeIdx !== -1) {
        store.state.edges[edgeIdx] = evaluateRoadPassability(store.state.edges[edgeIdx], {
          id: `sig-llm-${crypto.randomUUID().slice(0, 6)}`,
          source: 'crowd_sms',
          reportedDepthCm: Math.max(40, parsed.reportedWaterDepthCm),
          confidence: 0.72,
          timestamp: new Date().toISOString(),
          note: parsed.plainSummary,
        });
      }
    } else if (parsed.category === 'shelter_demand') {
      const targetShelter =
        store.state.shelters.find((s) =>
          parsed.locationHint.toLowerCase().includes(s.name.split(' ')[0].toLowerCase())
        ) ?? store.state.shelters[0];
      targetShelter.unmetDemand.waterLiters += parsed.waterLiters;
      targetShelter.unmetDemand.foodKcalUnits += parsed.foodRations;
      targetShelter.unmetDemand.medicalColdKits += parsed.medicalColdKits;
      if (parsed.urgency === 'P1') targetShelter.priorityTier = 'P1';
    } else if (parsed.category === 'supplier_stock') {
      store.state.depots[0].available.waterLiters += parsed.waterLiters;
      store.state.depots[0].available.foodKcalUnits += parsed.foodRations;
      store.state.depots[0].available.medicalColdKits += parsed.medicalColdKits;
    }

    store.recomputeSwarmPlan();
    recordAuditEvent(store.state, {
      actor: `Semantic Intake (${result.provider})`,
      role: req.principal!.role,
      mode: req.principal!.mode,
      standardTag: 'A2A',
      summary: `Parsed '${parsed.category}' for ${parsed.locationHint}: ${parsed.plainSummary}`,
    });
    store.persist();

    res.json({
      quarantined: false,
      provider: result.provider,
      durationMs: result.durationMs,
      parsed,
      state: store.getPublicState(),
    });
  });

  /**
   * OptiGuide What-If Copilot powered by Google Gemini.
   */
  router.post('/explain', validateBody(WhatIfSchema), async (req, res) => {
    const { question } = req.body as z.infer<typeof WhatIfSchema>;
    const reply = await answerWhatIfQuery(question, store.state);
    res.json(reply);
  });

  return router;
}
