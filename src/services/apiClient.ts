import type {
  AuthPrincipal,
  OfflineLeaseRecord,
  OperationalMode,
  OutboxOperation,
  ReadinessStatus,
  Role,
  SwarmState,
} from '../types/domain';
import { offlineStore } from './offlineStore';

async function requestJson<T>(url: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: string; reason?: string }).error
      ?? (data as { reason?: string }).reason
      ?? `Request failed (${res.status})`;
    const err = new Error(message) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export const apiClient = {
  getReadiness(): Promise<ReadinessStatus> {
    return requestJson<ReadinessStatus>('/api/auth/readiness');
  },

  async login(params: {
    email: string;
    displayName: string;
    agency: string;
    role: Role;
    mode: OperationalMode;
    offlinePin?: string;
    isOfflineUnlock?: boolean;
  }): Promise<{ token: string; principal: AuthPrincipal; offlineLease: { leaseToken: string; expiresAt: string } }> {
    const data = await requestJson<{
      token: string;
      principal: AuthPrincipal;
      offlineLease: { leaseToken: string; expiresAt: string; clientSalt?: string; pinDigest?: string };
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });

    const lease: OfflineLeaseRecord = {
      leaseToken: data.offlineLease.leaseToken,
      expiresAt: data.offlineLease.expiresAt,
      clientSalt: data.offlineLease.clientSalt,
      pinDigest: data.offlineLease.pinDigest,
      principal: data.principal,
    };
    offlineStore.saveLease(lease);
    return data;
  },

  async getState(token: string): Promise<SwarmState> {
    const state = await requestJson<SwarmState>('/api/swarm/state', {}, token);
    offlineStore.saveSwarmState(state);
    return state;
  },

  refreshLiveWeather(token: string) {
    return requestJson<{ weather: SwarmState['weather'] }>('/api/swarm/weather/live', {}, token);
  },

  optimizeSwarm(token: string): Promise<SwarmState> {
    return requestJson<SwarmState>('/api/swarm/optimize', { method: 'POST' }, token);
  },

  applyDecision(
    token: string,
    body: { decisionId: string; action: 'approve' | 'hold' | 'lock' | 'override'; note?: string }
  ): Promise<SwarmState> {
    return requestJson<SwarmState>(
      '/api/swarm/decision',
      { method: 'POST', body: JSON.stringify(body) },
      token
    );
  },

  parseIntake(token: string, rawText: string) {
    return requestJson<{
      quarantined: boolean;
      provider?: 'google_gemini_live' | 'deterministic_fallback';
      durationMs?: number;
      reason?: string;
      parsed?: { category: string; locationHint: string; plainSummary: string };
      state: SwarmState;
    }>('/api/intake/parse', { method: 'POST', body: JSON.stringify({ rawText }) }, token);
  },

  askOptiGuide(token: string, question: string) {
    return requestJson<{
      answer: string;
      provider: 'google_gemini_live' | 'deterministic_fallback';
      quarantined: boolean;
    }>('/api/intake/explain', { method: 'POST', body: JSON.stringify({ question }) }, token);
  },

  reportHazard(
    token: string,
    body: {
      edgeId: string;
      source: 'gauge' | 'sar' | 'vehicle_telemetry' | 'verified_responder' | 'crowd_sms';
      reportedDepthCm: number;
      confidence: number;
      note: string;
    }
  ) {
    return requestJson<{ edge: SwarmState['edges'][number]; spoofWithheld: boolean; state: SwarmState }>(
      '/api/swarm/hazards/report',
      { method: 'POST', body: JSON.stringify(body) },
      token
    );
  },

  commitSupplierLease(token: string, leaseId: string): Promise<SwarmState> {
    return requestJson<SwarmState>(
      '/api/swarm/suppliers/commit',
      { method: 'POST', body: JSON.stringify({ leaseId }) },
      token
    );
  },

  syncOutbox(token: string, operations: OutboxOperation[]) {
    return requestJson<{
      mergeStats: { mergedCount: number; skippedDuplicates: number; fencedConflicts: number };
      state: SwarmState;
    }>('/api/swarm/sync/outbox', { method: 'POST', body: JSON.stringify({ operations }) }, token);
  },

  resetScenario(token: string): Promise<SwarmState> {
    return requestJson<SwarmState>('/api/swarm/reset', { method: 'POST' }, token);
  },

  runScaleBenchmark(token: string) {
    return requestJson<{
      b100: { nodeCount: number; elapsedMs: number; feasible: boolean; assignedNodes: number };
      b500: { nodeCount: number; elapsedMs: number; feasible: boolean; assignedNodes: number };
    }>('/api/swarm/benchmark', {}, token);
  },

  syncDatabase(token: string) {
    return requestJson<{
      databaseStatus: NonNullable<SwarmState['databaseStatus']>;
      state: SwarmState;
    }>('/api/swarm/db-sync', { method: 'POST' }, token);
  },
};
