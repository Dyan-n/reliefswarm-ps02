import { describe, expect, it } from 'vitest';
import { createInitialSwarmState } from '../server/data/basinScenario.js';
import { evaluateRoadPassability, isSpoofWithheld } from '../server/engine/bayesianHazard.js';
import { mergeOfflineOutbox } from '../server/engine/crdtSync.js';
import { computeDeprivationCost, computeSphereDailyTarget } from '../server/engine/deprivation.js';
import { commitLease, reserveSplitOrderLeases } from '../server/engine/supplierLease.js';
import {
  benchmarkWarmStartScale,
  MAX_COLD_HOLDOVER_PERCENT,
  MIN_FUEL_RESERVE_PERCENT,
  runWarmStartOptimization,
} from '../server/engine/vrpOptimizer.js';

describe('Core Humanitarian OR, Hazard, Supplier, & CRDT Engines', () => {
  it('computes Holguin-Veras non-linear deprivation cost and Sphere daily baselines', () => {
    const c2 = computeDeprivationCost(2, 400, 1.5, true);
    const c6 = computeDeprivationCost(6, 400, 1.5, true);
    expect(c6).toBeGreaterThan(c2 * 3); // Convex exponential growth

    const sphere = computeSphereDailyTarget(200, 15);
    expect(sphere.waterLiters).toBe(3000); // 15 L * 200
    expect(sphere.foodKcalUnits).toBe(200); // 2100 kcal rations
    expect(sphere.medicalColdKits).toBe(15);
  });

  it('LE-1: withholds single uncorroborated crowd report from hard-closing arterial highway', () => {
    const state = createInitialSwarmState();
    const hwy12 = state.edges.find((e) => e.id === 'edge-hwy-12')!;
    const baseline = { ...hwy12, signals: [] };

    const afterSingleCrowd = evaluateRoadPassability(baseline, {
      id: 'sig-spoof-1',
      source: 'crowd_sms',
      reportedDepthCm: 95,
      confidence: 0.6,
      timestamp: new Date().toISOString(),
      note: 'Unverified social post claiming highway closed',
    });

    expect(isSpoofWithheld(afterSingleCrowd)).toBe(true);
    expect(afterSingleCrowd.status).not.toBe('closed');

    // Adding corroborating gauge sensor closes the corridor reliably
    const afterCorroboration = evaluateRoadPassability(afterSingleCrowd, {
      id: 'sig-gauge-2',
      source: 'gauge',
      reportedDepthCm: 90,
      confidence: 0.94,
      timestamp: new Date().toISOString(),
      note: 'River gauge confirms submersion',
    });
    expect(afterCorroboration.status).toBe('closed');
    expect(afterCorroboration.bayesianPassability).toBeLessThan(0.4);
  });

  it('prevents supplier double-booking across split-order TTL leases', () => {
    const state = createInitialSwarmState();
    // Request 7,000L water (Depot A has 6,500L, Depot C has 2,400L -> must split across both)
    const r1 = reserveSplitOrderLeases(state.depots, 'dec-1', {
      waterLiters: 7000,
      foodKcalUnits: 0,
      medicalColdKits: 30,
      shelterFuelKits: 0,
    });
    expect(r1.fullySatisfied).toBe(true);
    expect(r1.leases.length).toBe(2);

    // Concurrent second order requesting another 3,000L cannot double-book already soft-reserved water
    const r2 = reserveSplitOrderLeases(r1.depots, 'dec-2', {
      waterLiters: 3000,
      foodKcalUnits: 0,
      medicalColdKits: 0,
      shelterFuelKits: 0,
    });
    expect(r2.fullySatisfied).toBe(false);
    expect(r2.fulfilled.waterLiters).toBe(1900); // Only remaining unreserved 8900 - 7000 = 1900L

    // Phase-2 commit deducts stock atomically
    const commitRes = commitLease(r1.depots, r1.leases, r1.leases[0].id);
    expect(commitRes.committed).toBe(true);
  });

  it('LE-3: guarantees 100% hard constraint feasibility and beats 100N (<5s) / 500N (<15s) SLAs', () => {
    const state = createInitialSwarmState();
    const res = runWarmStartOptimization(state.edges, state.shelters, state.depots, state.vehicles);

    expect(res.decisions.length).toBe(3);
    for (const d of res.decisions) {
      expect(d.technicalDetails.feasibilityVerified).toBe(true);
      expect(d.fuelAfterPercent).toBeGreaterThanOrEqual(MIN_FUEL_RESERVE_PERCENT);
      expect(d.pcmHoldoverPercent).toBeLessThanOrEqual(MAX_COLD_HOLDOVER_PERCENT);
      expect(d.routeEdgeIds).not.toContain('edge-bridge-4');
      expect(d.routeEdgeIds).not.toContain('edge-island-road');
    }

    // Island camp must get multi-modal transfer leg
    const islandDec = res.decisions.find((d) => d.shelterId === 'shelter-island');
    expect(islandDec?.multiModalLeg).toBeTruthy();

    const b100 = benchmarkWarmStartScale(100);
    const b500 = benchmarkWarmStartScale(500);
    expect(b100.feasible).toBe(true);
    expect(b100.elapsedMs).toBeLessThan(5000);
    expect(b500.feasible).toBe(true);
    expect(b500.elapsedMs).toBeLessThan(15000);
  });

  it('LE-4: reconciles offline CRDT outbox idempotently and fences stale epochs', () => {
    const state = createInitialSwarmState();
    state.vehicles[0].epochId = 2;

    const ops = [
      {
        operationId: 'op-fresh-1',
        type: 'confirm_delivery' as const,
        vehicleId: state.vehicles[0].id,
        epochId: 2,
        createdAt: new Date().toISOString(),
        payload: { note: 'Delivered 400L water' },
      },
      {
        operationId: 'op-fresh-1', // Duplicate replay
        type: 'confirm_delivery' as const,
        vehicleId: state.vehicles[0].id,
        epochId: 2,
        createdAt: new Date().toISOString(),
        payload: { note: 'Replay' },
      },
      {
        operationId: 'op-stale-99',
        type: 'report_flood' as const,
        vehicleId: state.vehicles[0].id,
        epochId: 1, // Stale epoch < 2
        createdAt: new Date().toISOString(),
        payload: { edgeId: 'edge-hwy-12', reportedDepthCm: 80 },
      },
    ];

    const stats = mergeOfflineOutbox(state, ops);
    expect(stats.mergedCount).toBe(1);
    expect(stats.skippedDuplicates).toBe(1);
    expect(stats.fencedConflicts).toBe(1);
  });
});
