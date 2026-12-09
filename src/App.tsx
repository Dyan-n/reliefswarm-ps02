import { useCallback, useEffect, useState } from 'react';
import { LoginPage } from './components/auth/LoginPage';
import { ToastBanner } from './components/common/ToastBanner';
import { CommandCenter } from './components/dashboard/CommandCenter';
import { LeftNavRail, type NavView } from './components/layout/LeftNavRail';
import { RightInspectorRail } from './components/layout/RightInspectorRail';
import { AuditConsole } from './components/roles/AuditConsole';
import { DriverCockpit } from './components/roles/DriverCockpit';
import { SupplierPortal } from './components/roles/SupplierPortal';
import { apiClient } from './services/apiClient';
import { offlineStore } from './services/offlineStore';
import type { AuthPrincipal, OperationalMode, Role, SwarmState } from './types/domain';

function roleToDefaultView(role: Role): NavView {
  if (role === 'driver') return 'driver';
  if (role === 'supplier') return 'supplier';
  if (role === 'auditor') return 'audit';
  return 'command';
}

export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [principal, setPrincipal] = useState<AuthPrincipal | null>(null);
  const [mode, setMode] = useState<OperationalMode>('live');
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [activeView, setActiveView] = useState<NavView>('command');
  const [searchQuery, setSearchQuery] = useState('');
  const [swarmState, setSwarmState] = useState<SwarmState | null>(() =>
    offlineStore.getCachedSwarmState()
  );
  const [outboxCount, setOutboxCount] = useState<number>(() => offlineStore.getOutbox().length);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'warning' | 'success' } | null>(
    null
  );

  const notify = useCallback((msg: string, tone: 'info' | 'warning' | 'success' = 'info') => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onOnline = async () => {
      setIsOffline(false);
      const pending = offlineStore.getOutbox();
      if (token && pending.length > 0) {
        try {
          const res = await apiClient.syncOutbox(token, pending);
          offlineStore.clearOutbox();
          setOutboxCount(0);
          setSwarmState(res.state);
          notify(`Connection restored — merged ${res.mergeStats.mergedCount} offline update(s).`, 'success');
        } catch {
          // Keep outbox safely queued
        }
      }
    };
    const onOffline = () => setIsOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [token, notify]);

  const handleAuthenticated = async (
    nextToken: string,
    nextPrincipal: AuthPrincipal,
    nextMode: OperationalMode
  ) => {
    setToken(nextToken);
    setPrincipal(nextPrincipal);
    setMode(nextMode);
    setActiveView(roleToDefaultView(nextPrincipal.role));

    if (!isOffline) {
      try {
        const fresh = await apiClient.getState(nextToken);
        setSwarmState(fresh);
      } catch {
        const cached = offlineStore.getCachedSwarmState();
        if (cached) setSwarmState(cached);
      }
    }
  };

  const handleToggleOffline = async () => {
    const nextOffline = !isOffline;
    setIsOffline(nextOffline);
    if (!nextOffline && token) {
      const pending = offlineStore.getOutbox();
      if (pending.length > 0) {
        try {
          const res = await apiClient.syncOutbox(token, pending);
          offlineStore.clearOutbox();
          setOutboxCount(0);
          setSwarmState(res.state);
          notify(`Back online — merged ${res.mergeStats.mergedCount} queued field update(s).`, 'success');
          return;
        } catch {
          // Retain outbox safely
        }
      }
      notify('Network restored · Auto-sync active.', 'success');
    } else if (nextOffline) {
      notify('Offline mode active — CRDT edge queue enabled.', 'warning');
    }
  };

  const handleRefreshWeather = async () => {
    if (!token || !swarmState) return;
    if (isOffline) {
      notify('Offline mode active — using last verified river gauge readings.', 'warning');
      return;
    }
    try {
      const res = await apiClient.refreshLiveWeather(token);
      const next = { ...swarmState, weather: res.weather };
      setSwarmState(next);
      offlineStore.saveSwarmState(next);
      notify('Live Open-Meteo weather & river discharge synced.', 'success');
    } catch {
      notify('Weather API slow; keeping cached basin telemetry.', 'warning');
    }
  };

  const handleTestSpoof = async () => {
    if (!token || !swarmState) return;
    if (isOffline) return;
    try {
      const res = await apiClient.reportHazard(token, {
        edgeId: 'edge-hwy-12',
        source: 'crowd_sms',
        reportedDepthCm: 95,
        confidence: 0.6,
        note: 'Single unverified social post claiming Highway 12 flooded',
      });
      setSwarmState(res.state);
      offlineStore.saveSwarmState(res.state);
      notify(
        res.spoofWithheld
          ? `Spoof Guard: Held Highway 12 at '${res.edge.status}' (P=${res.edge.bayesianPassability}) pending 2nd source.`
          : 'Corroborated signal updated corridor.',
        res.spoofWithheld ? 'warning' : 'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Spoof test error', 'warning');
    }
  };

  const handleCommitLease = async (leaseId: string) => {
    if (!token) return;
    try {
      const next = await apiClient.commitSupplierLease(token, leaseId);
      setSwarmState(next);
      offlineStore.saveSwarmState(next);
      notify('Supplier hold locked atomically for pickup.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to lock lease', 'warning');
    }
  };

  const updateSwarmState = (next: SwarmState) => {
    setSwarmState(next);
    offlineStore.saveSwarmState(next);
  };

  return (
    <div className="min-h-screen bg-[#0b0e0f] text-[#f8fafc] flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-emerald-400 focus:text-slate-950 focus:text-xs focus:font-bold"
      >
        Skip to main content
      </a>

      {!token || !principal ? (
        <LoginPage
          isOffline={isOffline}
          onToggleOfflineSim={handleToggleOffline}
          onAuthenticated={handleAuthenticated}
          onNotify={notify}
        />
      ) : (
        <div className="flex-1 flex flex-col">
          {/* Unmistakable Practice Drill Visual Barrier */}
          {mode === 'drill' && (
            <div role="alert" className="w-full">
              <div className="h-2 w-full drill-hazard-stripes" aria-hidden="true" />
              <div className="bg-amber-400 text-slate-950 px-4 py-1.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span>PRACTICE DRILL MODE — TRAINING SANDBOX ONLY (NO REAL UNITS DISPATCHED)</span>
                <button
                  type="button"
                  onClick={() => setMode('live')}
                  className="underline hover:opacity-75"
                >
                  Return to Live Operations
                </button>
              </div>
            </div>
          )}

          {/* 3-Column Bento Command Architecture matching Image 1 */}
          <div className="max-w-[1440px] w-full mx-auto p-3 sm:p-5 flex-1">
            <div className="obsidian-shell rounded-3xl p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-[235px_minmax(0,1fr)_275px] gap-4 items-stretch shadow-2xl">
              <div className="min-w-0">
                <LeftNavRail
                  principal={principal}
                  activeView={activeView}
                  searchQuery={searchQuery}
                  vehicles={swarmState?.vehicles ?? []}
                  auditLog={swarmState?.auditLog ?? []}
                  isOffline={isOffline}
                  outboxCount={outboxCount}
                  onSearchChange={setSearchQuery}
                  onSelectView={setActiveView}
                  onChangeRole={(nextRole) => {
                    setPrincipal({ ...principal, role: nextRole });
                    setActiveView(roleToDefaultView(nextRole));
                  }}
                  onSyncOrLock={() => {
                    setToken(null);
                    setPrincipal(null);
                    notify('Session locked securely.', 'info');
                  }}
                />
              </div>

              <div className="min-w-0">
                {!swarmState ? (
                  <main id="main-content" className="p-8 text-center text-sm text-slate-300">
                    Loading basin scenario...
                  </main>
                ) : activeView === 'driver' ? (
                  <DriverCockpit
                    token={token}
                    state={swarmState}
                    isOffline={isOffline}
                    outboxCount={outboxCount}
                    onOutboxUpdated={setOutboxCount}
                    onStateUpdated={updateSwarmState}
                    onNotify={notify}
                  />
                ) : activeView === 'supplier' ? (
                  <SupplierPortal
                    token={token}
                    state={swarmState}
                    role={principal.role}
                    onStateUpdated={updateSwarmState}
                    onNotify={notify}
                  />
                ) : activeView === 'audit' ? (
                  <AuditConsole
                    token={token}
                    state={swarmState}
                    onStateUpdated={updateSwarmState}
                    onNotify={notify}
                  />
                ) : (
                  <CommandCenter
                    token={token}
                    state={swarmState}
                    role={principal.role}
                    mode={mode}
                    isOffline={isOffline}
                    searchQuery={searchQuery}
                    onStateUpdated={updateSwarmState}
                    onNotify={notify}
                  />
                )}
              </div>

              <div className="min-w-0">
                {swarmState && (
                  <RightInspectorRail
                    state={swarmState}
                    role={principal.role}
                    mode={mode}
                    isOffline={isOffline}
                    onRefreshWeather={handleRefreshWeather}
                    onTestSpoof={handleTestSpoof}
                    onToggleOffline={handleToggleOffline}
                    onToggleMode={() => setMode((m) => (m === 'live' ? 'drill' : 'live'))}
                    onCommitLease={handleCommitLease}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ToastBanner
        message={toast?.msg ?? null}
        tone={toast?.tone}
        onDismiss={() => setToast(null)}
      />
    </div>
  );
}

export default App;
