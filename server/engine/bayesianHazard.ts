import type { EvidenceSignal, HazardSourceType, RoadEdge, RoadStatus } from '../types.js';

const SOURCE_RELIABILITY: Record<HazardSourceType, number> = {
  gauge: 0.92,
  sar: 0.90,
  vehicle_telemetry: 0.88,
  verified_responder: 0.93,
  crowd_sms: 0.42, // Single unverified citizen signal cannot independently close an arterial road
};

/**
 * Bayesian log-odds passability fusion across heterogeneous sensor, satellite, telemetry,
 * and crowdsourced inputs. Enforces anti-spoofing guard (PR-07):
 * A single uncorroborated crowd report produces a cautious soft degradation, never a hard cut.
 */
export function evaluateRoadPassability(edge: RoadEdge, extraSignal?: EvidenceSignal): RoadEdge {
  const signals = extraSignal ? [...edge.signals, extraSignal] : [...edge.signals];

  // Prior passability adjusted gently for bridge / low-elevation vulnerability
  let priorPassable = edge.isLowElevation ? 0.72 : 0.93;
  if (edge.isBridge) priorPassable -= 0.06;

  let logOdds = Math.log(priorPassable / (1 - priorPassable));
  let maxReportedDepth = 0;
  const severeTrustedSources = new Set<string>();
  const severeSignals: EvidenceSignal[] = [];

  for (const sig of signals) {
    const reliability = SOURCE_RELIABILITY[sig.source] * Math.max(0.1, Math.min(1.0, sig.confidence));
    const isSevereFlood = sig.reportedDepthCm >= 35;

    if (isSevereFlood) {
      severeSignals.push(sig);
      if (sig.source !== 'crowd_sms' || sig.confidence >= 0.85) {
        severeTrustedSources.add(sig.source);
      }
      maxReportedDepth = Math.max(maxReportedDepth, sig.reportedDepthCm);
      // Likelihood ratio favoring impassable state
      const penaltyWeight = sig.source === 'crowd_sms' ? 1.15 : 3.2;
      logOdds -= reliability * penaltyWeight;
    } else {
      logOdds += reliability * 0.9;
    }
  }

  let posteriorPassable = 1 / (1 + Math.exp(-logOdds));

  // Anti-spoof guardrail: block hard closure (< 0.40) unless corroborated by at least one trusted
  // severe flood sensor (gauge, SAR, telemetry, responder) or multiple severe reports
  const hasCorroboration =
    severeTrustedSources.size >= 2 ||
    (severeTrustedSources.size >= 1 && (severeSignals.length >= 2 || severeTrustedSources.has('sar') || severeTrustedSources.has('gauge')));
  if (severeSignals.length > 0 && !hasCorroboration && posteriorPassable < 0.48) {
    posteriorPassable = 0.52; // Hold in soft caution state until corroborated
  }

  posteriorPassable = Number(Math.max(0.02, Math.min(0.99, posteriorPassable)).toFixed(2));

  let status: RoadStatus = 'passable';
  if (posteriorPassable < 0.40) status = 'closed';
  else if (posteriorPassable < 0.75) status = 'degraded';

  // Special case for boat/drone corridors which remain passable despite deep water
  if (
    edge.allowedModes.every((m) => m === 'rescue_boat' || m === 'uav_drone') &&
    signals.length === 0
  ) {
    return edge;
  }

  return {
    ...edge,
    signals,
    waterDepthCm: signals.length > 0 ? Math.max(edge.waterDepthCm, maxReportedDepth) : edge.waterDepthCm,
    bayesianPassability: posteriorPassable,
    status,
  };
}

/**
 * Checks whether uncorroborated crowd flood alerts were correctly withheld from hard-closing a road.
 */
export function isSpoofWithheld(updatedEdge: RoadEdge): boolean {
  const severeSignals = updatedEdge.signals.filter((s) => s.reportedDepthCm >= 35);
  const onlyUncorroboratedCrowd =
    severeSignals.length > 0 &&
    severeSignals.every((s) => s.source === 'crowd_sms' && s.confidence < 0.85);
  return onlyUncorroboratedCrowd && updatedEdge.status !== 'closed';
}
