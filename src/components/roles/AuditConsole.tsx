import React, { useState } from 'react';
import { apiClient } from '../../services/apiClient';
import type { SwarmState } from '../../types/domain';
import { StatusBadge } from '../common/StatusBadge';

interface AuditConsoleProps {
  token: string;
  state: SwarmState;
  onStateUpdated: (next: SwarmState) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

export const AuditConsole: React.FC<AuditConsoleProps> = ({
  token,
  state,
  onStateUpdated,
  onNotify,
}) => {
  const [testingSpoof, setTestingSpoof] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);

  const dbStatus = state.databaseStatus ?? {
    primary: 'sqlite_wal' as const,
    status: 'sqlite_only' as const,
    dbName: 'sqlite_wal',
    lastSyncAt: null,
    pendingSync: false,
  };

  const handleSyncDb = async () => {
    setSyncingDb(true);
    try {
      const res = await apiClient.syncDatabase(token);
      onStateUpdated(res.state);
      onNotify(
        res.databaseStatus.status === 'connected'
          ? `Synced to MongoDB Atlas (${res.databaseStatus.dbName}).`
          : `Saved to local SQLite WAL (${res.databaseStatus.status}).`,
        res.databaseStatus.status === 'degraded_offline' ? 'warning' : 'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Database sync check failed', 'warning');
    } finally {
      setSyncingDb(false);
    }
  };

  const handleTestSpoof = async () => {
    setTestingSpoof(true);
    try {
      const res = await apiClient.reportHazard(token, {
        edgeId: 'edge-hwy-12',
        source: 'crowd_sms',
        reportedDepthCm: 95,
        confidence: 0.6,
        note: 'Unverified single social post claiming Highway 12 submerged',
      });
      onStateUpdated(res.state);
      onNotify(
        res.spoofWithheld
          ? `Spoof Guard Active: Held Highway 12 at '${res.edge.status}' (P=${res.edge.bayesianPassability}) awaiting 2nd source.`
          : 'Corroborated signal updated corridor.',
        res.spoofWithheld ? 'warning' : 'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test failed', 'warning');
    } finally {
      setTestingSpoof(false);
    }
  };

  return (
    <main id="main-content" className="starfield-bg rounded-2xl border border-[#232b2f] p-5 sm:p-7 space-y-5">
      <header>
        <h1 className="text-lg sm:text-xl font-bold text-white">Safety Corroboration &amp; Security Audit</h1>
        <p className="text-xs text-slate-300 mt-0.5">
          Bayesian anti-spoofing, prompt-injection firewall logs, and signed CAP/EDXL-RM audit records
        </p>
      </header>

      <section aria-label="Database persistence status" className="obsidian-card p-5 rounded-2xl flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">Database Persistence Engine</h2>
            <StatusBadge
              variant={
                dbStatus.status === 'connected'
                  ? 'safe'
                  : dbStatus.status === 'degraded_offline'
                    ? 'caution'
                    : 'info'
              }
              label={
                dbStatus.primary === 'mongodb_atlas'
                  ? `MongoDB Atlas · ${dbStatus.status.toUpperCase()}`
                  : 'SQLite WAL · LOCAL'
              }
            />
          </div>
          <p className="text-xs text-slate-300">
            Active Store: <span className="font-mono text-slate-200">{dbStatus.dbName}</span>
            {dbStatus.lastSyncAt
              ? ` · Last Cloud Sync: ${new Date(dbStatus.lastSyncAt).toLocaleTimeString()}`
              : ' · Configure MONGODB_URI in .env to mirror WAL snapshots to MongoDB Atlas'}
          </p>
        </div>
        <button
          type="button"
          disabled={syncingDb}
          onClick={handleSyncDb}
          className="obsidian-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold"
        >
          {syncingDb ? 'Checking Sync...' : 'Sync & Verify DB'}
        </button>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section aria-label="Bayesian road corroboration" className="obsidian-card p-5 rounded-2xl space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Road Hazard Corroboration</h2>
              <p className="text-xs text-slate-300">Single crowd SMS cannot close highways alone</p>
            </div>
            <button
              type="button"
              disabled={testingSpoof}
              onClick={handleTestSpoof}
              className="emerald-cta px-3 py-1.5 rounded-xl text-xs"
            >
              {testingSpoof ? 'Testing...' : 'Test Crowd Alert'}
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {state.edges.map((edge) => (
              <div
                key={edge.id}
                className="p-3 rounded-xl border border-[#263035] bg-[#121618] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-white">{edge.name}</div>
                  <div className="text-slate-300">
                    Depth: {edge.waterDepthCm} cm · P(pass): {edge.bayesianPassability} ·{' '}
                    {edge.signals.length} signal(s)
                  </div>
                </div>
                <StatusBadge
                  variant={edge.status === 'closed' ? 'critical' : edge.status === 'degraded' ? 'caution' : 'safe'}
                  label={edge.status.toUpperCase()}
                />
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Prompt-injection quarantine log" className="obsidian-card p-5 rounded-2xl space-y-3 min-w-0">
          <div>
            <h2 className="text-sm font-bold text-white">Security Quarantine (Prompt-Injection Firewall)</h2>
            <p className="text-xs text-slate-300">
              Malicious external instructions isolated before reaching Gemini or optimization solvers
            </p>
          </div>

          {state.quarantineLog.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-400/10 border border-emerald-400/25 text-xs text-slate-200">
              No blocked payloads yet. Click <strong>+ Test Security Block</strong> in the Command composer to test live.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {state.quarantineLog.map((q) => (
                <div key={q.id} className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/35 space-y-1 overflow-hidden">
                  <div className="font-semibold text-rose-200 [overflow-wrap:anywhere]">{q.reason}</div>
                  <div className="font-mono text-slate-200 [overflow-wrap:anywhere]">{q.rawText}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section aria-label="Signed emergency audit trail" className="obsidian-card p-5 rounded-2xl space-y-3">
        <h2 className="text-sm font-bold text-white">Signed Audit Trail (CAP v1.2 / EDXL-RM / WHO VAR)</h2>
        <div className="space-y-2 text-xs max-h-60 overflow-y-auto">
          {state.auditLog.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-xl border border-[#263035] bg-[#121618] flex flex-wrap items-center justify-between gap-2"
            >
              <div className="text-slate-100">
                <span className="font-semibold text-emerald-300">[{entry.standardTag}]</span>{' '}
                {entry.summary}
              </div>
              <span className="text-slate-300">
                {entry.actor} ({entry.role}) · {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
};
