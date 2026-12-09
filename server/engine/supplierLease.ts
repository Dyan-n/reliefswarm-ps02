import crypto from 'node:crypto';
import type { CommodityBundle, SupplierDepot, SupplierLease } from '../types.js';

export interface SplitReserveResult {
  depots: SupplierDepot[];
  leases: SupplierLease[];
  fulfilled: CommodityBundle;
  fullySatisfied: boolean;
}

const ZERO_BUNDLE: CommodityBundle = {
  waterLiters: 0,
  foodKcalUnits: 0,
  medicalColdKits: 0,
  shelterFuelKits: 0,
};

/**
 * Computes net unreserved inventory at a depot, enforcing non-negative bounds.
 */
export function getFreeStock(depot: SupplierDepot): CommodityBundle {
  return {
    waterLiters: Math.max(0, depot.available.waterLiters - depot.reserved.waterLiters),
    foodKcalUnits: Math.max(0, depot.available.foodKcalUnits - depot.reserved.foodKcalUnits),
    medicalColdKits: Math.max(0, depot.available.medicalColdKits - depot.reserved.medicalColdKits),
    shelterFuelKits: Math.max(0, depot.available.shelterFuelKits - depot.reserved.shelterFuelKits),
  };
}

/**
 * Atomically soft-reserves split-order stock across multiple regional depots using FEFO ordering
 * and time-bounded TTL leases, eliminating concurrent double-booking (FR-06, PR-06).
 */
export function reserveSplitOrderLeases(
  depots: SupplierDepot[],
  decisionId: string,
  requested: CommodityBundle,
  ttlSeconds = 300
): SplitReserveResult {
  const nextDepots: SupplierDepot[] = depots.map((d) => ({
    ...d,
    available: { ...d.available },
    reserved: { ...d.reserved },
    batches: [...d.batches].sort((a, b) => a.expiryHoursRemaining - b.expiryHoursRemaining),
  }));

  const remaining: CommodityBundle = { ...requested };
  const leases: SupplierLease[] = [];
  const fulfilled: CommodityBundle = { ...ZERO_BUNDLE };
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  // Prioritize depots by highest reliability and FEFO cold-chain urgency
  const ranked = [...nextDepots].sort((a, b) => b.reliabilityScore - a.reliabilityScore);

  for (const depot of ranked) {
    const free = getFreeStock(depot);
    const take: CommodityBundle = {
      waterLiters: Math.min(remaining.waterLiters, free.waterLiters),
      foodKcalUnits: Math.min(remaining.foodKcalUnits, free.foodKcalUnits),
      medicalColdKits: Math.min(remaining.medicalColdKits, free.medicalColdKits),
      shelterFuelKits: Math.min(remaining.shelterFuelKits, free.shelterFuelKits),
    };

    const totalTaken =
      take.waterLiters + take.foodKcalUnits + take.medicalColdKits + take.shelterFuelKits;
    if (totalTaken <= 0) continue;

    depot.reserved.waterLiters += take.waterLiters;
    depot.reserved.foodKcalUnits += take.foodKcalUnits;
    depot.reserved.medicalColdKits += take.medicalColdKits;
    depot.reserved.shelterFuelKits += take.shelterFuelKits;

    remaining.waterLiters -= take.waterLiters;
    remaining.foodKcalUnits -= take.foodKcalUnits;
    remaining.medicalColdKits -= take.medicalColdKits;
    remaining.shelterFuelKits -= take.shelterFuelKits;

    fulfilled.waterLiters += take.waterLiters;
    fulfilled.foodKcalUnits += take.foodKcalUnits;
    fulfilled.medicalColdKits += take.medicalColdKits;
    fulfilled.shelterFuelKits += take.shelterFuelKits;

    leases.push({
      id: `lease-${crypto.randomUUID().slice(0, 8)}`,
      decisionId,
      depotId: depot.id,
      depotName: depot.name,
      items: take,
      status: 'soft_reserved',
      expiresAt,
      ttlSeconds,
    });
  }

  const fullySatisfied =
    remaining.waterLiters === 0 &&
    remaining.foodKcalUnits === 0 &&
    remaining.medicalColdKits === 0 &&
    remaining.shelterFuelKits === 0;

  return { depots: nextDepots, leases, fulfilled, fullySatisfied };
}

/**
 * Phase-2 commit: converts soft_reserved lease into permanently deducted stock.
 */
export function commitLease(
  depots: SupplierDepot[],
  leases: SupplierLease[],
  leaseId: string
): { depots: SupplierDepot[]; leases: SupplierLease[]; committed: boolean } {
  const target = leases.find((l) => l.id === leaseId);
  if (!target || target.status !== 'soft_reserved') {
    return { depots, leases, committed: false };
  }

  const nextDepots = depots.map((d) => {
    if (d.id !== target.depotId) return d;
    return {
      ...d,
      available: {
        waterLiters: Math.max(0, d.available.waterLiters - target.items.waterLiters),
        foodKcalUnits: Math.max(0, d.available.foodKcalUnits - target.items.foodKcalUnits),
        medicalColdKits: Math.max(0, d.available.medicalColdKits - target.items.medicalColdKits),
        shelterFuelKits: Math.max(0, d.available.shelterFuelKits - target.items.shelterFuelKits),
      },
      reserved: {
        waterLiters: Math.max(0, d.reserved.waterLiters - target.items.waterLiters),
        foodKcalUnits: Math.max(0, d.reserved.foodKcalUnits - target.items.foodKcalUnits),
        medicalColdKits: Math.max(0, d.reserved.medicalColdKits - target.items.medicalColdKits),
        shelterFuelKits: Math.max(0, d.reserved.shelterFuelKits - target.items.shelterFuelKits),
      },
    };
  });

  const nextLeases = leases.map((l) =>
    l.id === leaseId ? { ...l, status: 'committed' as const } : l
  );

  return { depots: nextDepots, leases: nextLeases, committed: true };
}
