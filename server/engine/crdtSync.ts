import type { SwarmState } from '../types.js';

export interface OutboxOperation {
  operationId: string;
  type: 'confirm_delivery' | 'report_flood' | 'request_help';
  vehicleId: string;
  epochId: number;
  createdAt: string;
  payload: {
    edgeId?: string;
    reportedDepthCm?: number;
    note?: string;
    pcmTempC?: number;
  };
}

/**
 * Conflict-Free Replicated (CRDT-style) outbox merger with monotonic epoch fencing
 * and idempotent operation deduplication (FR-12, PR-08, LE-4).
 */
export function mergeOfflineOutbox(
  state: SwarmState,
  operations: OutboxOperation[]
): {
  mergedCount: number;
  skippedDuplicates: number;
  fencedConflicts: number;
  appliedIds: string[];
} {
  const seen = new Set(state.appliedOutboxIds);
  let mergedCount = 0;
  let skippedDuplicates = 0;
  let fencedConflicts = 0;
  const appliedIds: string[] = [];

  for (const op of operations) {
    if (seen.has(op.operationId)) {
      skippedDuplicates += 1;
      continue;
    }

    const vehicle = state.vehicles.find((v) => v.id === op.vehicleId);
    if (vehicle && op.epochId < vehicle.epochId) {
      fencedConflicts += 1;
      seen.add(op.operationId);
      appliedIds.push(op.operationId);
      continue;
    }

    seen.add(op.operationId);
    appliedIds.push(op.operationId);
    mergedCount += 1;
  }

  state.appliedOutboxIds = [...seen];
  return { mergedCount, skippedDuplicates, fencedConflicts, appliedIds };
}
