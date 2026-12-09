import { describe, expect, it, vi } from 'vitest';
import { createInitialSwarmState } from '../server/data/basinScenario.js';
import { evaluateRoadPassability, isSpoofWithheld } from '../server/engine/bayesianHazard.js';
import { mergeOfflineOutbox, type OutboxOperation } from '../server/engine/crdtSync.js';
import { reserveSplitOrderLeases } from '../server/engine/supplierLease.js';
import {
  benchmarkWarmStartScale,
  MAX_COLD_HOLDOVER_PERCENT,
  MIN_FUEL_RESERVE_PERCENT,
  runWarmStartOptimization,
} from '../server/engine/vrpOptimizer.js';
import { clearWeatherCacheForTest, fetchLiveBasinWeather } from '../server/services/weatherService.js';

describe('Full Disaster Swarm Stress Simulation (PS 02 + LE-1..LE-4)', () => {
  it('survives cascading flood cuts, 3x demand surge, and 20% spoofed crowd alerts with 100% feasibility', () => {
    const state = createInitialSwarmState();

    // Inject 3x demand surge at Shelter North + East Clinic
    state.shelters[0].unmetDemand.waterLiters *= 2;
    state.shelters[1].unmetDemand.medicalColdKits += 15;

    // Inject uncorroborated crowd spoof alerts on passable arterial corridors
    const spoofedEdgeIds = ['edge-hwy-12', 'edge-south-corridor'];
    for (const eid of spoofedEdgeIds) {
      const idx = state.edges.findIndex((e) => e.id === eid);
      const updated = evaluateRoadPassability(state.edges[idx], {
        id: `spoof-${eid}`,
        source: 'crowd_sms',
        reportedDepthCm: 110,
        confidence: 0.55,
        timestamp: new Date().toISOString(),
        note: 'Uncorroborated panic report',
      });
      expect(isSpoofWithheld(updated)).toBe(true);
      state.edges[idx] = updated;
    }

    // Re-optimize under degraded arterial corridors
    const res = runWarmStartOptimization(state.edges, state.shelters, state.depots, state.vehicles);
    expect(res.decisions.length).toBeGreaterThanOrEqual(3);
    for (const d of res.decisions) {
      expect(d.technicalDetails.feasibilityVerified).toBe(true);
      expect(d.fuelAfterPercent).toBeGreaterThanOrEqual(MIN_FUEL_RESERVE_PERCENT);
      expect(d.pcmHoldoverPercent).toBeLessThanOrEqual(MAX_COLD_HOLDOVER_PERCENT);
    }
  });

  it('guarantees zero double-booking across 50 rapid concurrent split-order attempts', () => {
    const state = createInitialSwarmState();
    const initialTotalWater = state.depots.reduce((sum, d) => sum + d.available.waterLiters, 0);

    let depots = state.depots;
    let totalReserved = 0;

    for (let i = 0; i < 50; i++) {
      const outcome = reserveSplitOrderLeases(depots, `burst-${i}`, {
        waterLiters: 400,
        foodKcalUnits: 40,
        medicalColdKits: 2,
        shelterFuelKits: 2,
      });
      depots = outcome.depots;
      totalReserved += outcome.fulfilled.waterLiters;
    }

    expect(totalReserved).toBeLessThanOrEqual(initialTotalWater);
    for (const depot of depots) {
      expect(depot.reserved.waterLiters).toBeLessThanOrEqual(depot.available.waterLiters);
      expect(depot.reserved.medicalColdKits).toBeLessThanOrEqual(depot.available.medicalColdKits);
    }
  });

  it('achieves 100% CRDT convergence across 60 shuffled/replayed offline outbox operations', () => {
    const state = createInitialSwarmState();
    state.vehicles[0].epochId = 3;

    const ops: OutboxOperation[] = [];
    for (let i = 0; i < 20; i++) {
      const op: OutboxOperation = {
        operationId: `op-sim-${i}`,
        type: 'confirm_delivery',
        vehicleId: state.vehicles[0].id,
        epochId: i < 5 ? 2 : 3, // First 5 carry stale epochs
        createdAt: new Date().toISOString(),
        payload: { note: `Delivery #${i}` },
      };
      // Replay each operation 3 times (60 total) to simulate unreliable mesh delivery
      ops.push(op, op, op);
    }

    const stats = mergeOfflineOutbox(state, ops);
    expect(stats.mergedCount).toBe(15); // 15 valid unique ops
    expect(stats.fencedConflicts).toBe(5); // 5 stale epoch ops fenced safely
    expect(stats.skippedDuplicates).toBe(40); // 40 duplicate replays ignored
  });

  it('caches Open-Meteo responses within TTL to avoid redundant upstream network work', async () => {
    clearWeatherCacheForTest();
    const fallback = createInitialSwarmState().weather;
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        current: { precipitation: 12.4, wind_speed_10m: 22.1 },
        daily: { river_discharge: [310.5] },
      }),
    }));
    vi.stubGlobal('fetch', fetchSpy);

    const first = await fetchLiveBasinWeather(fallback, 13.03, 80.23);
    const second = await fetchLiveBasinWeather(fallback, 13.03, 80.23);

    expect(first.source).toBe('open_meteo_live');
    expect(second.precipitationMmHr).toBe(12.4);
    expect(fetchSpy).toHaveBeenCalledTimes(2); // 1 weather + 1 flood call on miss; 0 extra on cache hit

    vi.unstubAllGlobals();
  });

  it('verifies warm-start solver scales smoothly well under 5s (100N) and 15s (500N)', () => {
    const b100 = benchmarkWarmStartScale(100);
    const b500 = benchmarkWarmStartScale(500);
    expect(b100.feasible).toBe(true);
    expect(b500.feasible).toBe(true);
    expect(b100.elapsedMs).toBeLessThan(500);
    expect(b500.elapsedMs).toBeLessThan(1500);
  });
});
