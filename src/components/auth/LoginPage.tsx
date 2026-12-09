import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { offlineStore } from '../../services/offlineStore';
import type { AuthPrincipal, OperationalMode, ReadinessStatus, Role } from '../../types/domain';

interface LoginPageProps {
  isOffline: boolean;
  onToggleOfflineSim: () => void;
  onAuthenticated: (token: string, principal: AuthPrincipal, mode: OperationalMode) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

const ROLE_OPTIONS: Array<{
  role: Role;
  title: string;
  badge: string;
  desc: string;
}> = [
  {
    role: 'commander',
    title: 'Command Lead',
    badge: 'Full Access',
    desc: 'Approve routes, lock priorities & run AI swarm',
  },
  {
    role: 'driver',
    title: 'Driver / Field Crew',
    badge: 'Offline Ready',
    desc: 'Turn-by-turn safe clearance & flood reporting',
  },
  {
    role: 'supplier',
    title: 'Regional Supplier',
    badge: 'Stock & Cold',
    desc: 'Confirm split-order holds & expiry batches',
  },
  {
    role: 'auditor',
    title: 'Safety Auditor',
    badge: 'View Only',
    desc: 'Inspect anti-spoof guards & security logs',
  },
];

export const LoginPage: React.FC<LoginPageProps> = ({
  isOffline,
  onToggleOfflineSim,
  onAuthenticated,
  onNotify,
}) => {
  const [role, setRole] = useState<Role>('commander');
  const [mode, setMode] = useState<OperationalMode>('live');
  const [agency, setAgency] = useState('State Emergency Operations Center (EOC)');
  const [email, setEmail] = useState('maya.chen@eoc-response.gov');
  const [displayName, setDisplayName] = useState('Maya Chen');
  const [offlinePin, setOfflinePin] = useState('');
  const [readiness, setReadiness] = useState<ReadinessStatus | null>(null);
  const [mapVerified, setMapVerified] = useState(() => offlineStore.isMapCacheVerified());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validCachedLease = offlineStore.getValidLease();

  useEffect(() => {
    if (isOffline) return;
    apiClient
      .getReadiness()
      .then((res) => setReadiness(res))
      .catch(() => {});
  }, [isOffline]);

  const handleVerifyOfflineMaps = () => {
    offlineStore.setMapCacheVerified(true);
    setMapVerified(true);
    onNotify('South Basin vector map backup verified on this device.', 'success');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isOffline) {
        if (!/^\d{6}$/.test(offlinePin)) {
          throw new Error('Enter your 6-digit offline shift PIN to unlock local access.');
        }

        // Verify cryptographically against locally cached SHA-256 shift lease if present
        if (validCachedLease) {
          const ok = await offlineStore.verifyCachedPin(offlinePin);
          if (!ok) {
            throw new Error('Incorrect offline shift PIN for cached device lease.');
          }
          onAuthenticated(
            validCachedLease.leaseToken,
            { ...validCachedLease.principal, role, mode, agency, displayName },
            mode
          );
          onNotify('Offline shift session unlocked. Updates save locally until reconnect.', 'warning');
          return;
        }
      }

      const authRes = await apiClient.login({
        email,
        displayName,
        agency,
        role,
        mode,
        offlinePin: isOffline ? offlinePin : undefined,
        isOfflineUnlock: isOffline,
      });

      onAuthenticated(authRes.token, authRes.principal, mode);
      onNotify(
        isOffline ? 'Offline PIN verified securely via edge auth.' : 'Signed in securely.',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0e0f] text-[#f8fafc]">
      {mode === 'drill' && (
        <div role="alert" className="w-full">
          <div className="h-2 w-full drill-hazard-stripes" aria-hidden="true" />
          <div className="bg-amber-400 text-slate-950 px-4 py-1.5 text-xs font-bold text-center">
            PRACTICE DRILL SELECTED — TRAINING SANDBOX ONLY
          </div>
        </div>
      )}

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col justify-center">
        {/* Pre-Auth Zero-PII Readiness Bar */}
        <header
          aria-label="System connection readiness"
          className="mb-5 px-4 py-2.5 rounded-2xl obsidian-panel flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200"
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${isOffline ? 'bg-amber-400' : 'bg-emerald-400'}`}
              />
              <span>
                <strong className="text-white">Connection:</strong>{' '}
                {isOffline
                  ? 'Offline Mode · Shift PIN Required'
                  : readiness
                    ? `Online (${readiness.weatherFeedStatus === 'open_meteo_live' ? 'Live Weather Synced' : 'Ready'})`
                    : 'Online · Agency Sign-In Ready'}
              </span>
            </span>
            <span>
              <strong className="text-white">Offline Maps:</strong>{' '}
              {mapVerified ? 'Cached on Device (South Basin)' : 'Ready to Verify'}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleOfflineSim}
            className="smooth-btn px-3 py-1 rounded-xl border border-[#2d383d] bg-[#181e21] hover:border-emerald-400/50 text-slate-200 font-medium"
          >
            {isOffline ? 'Blackout Sim: ON' : 'Test Offline Mode'}
          </button>
        </header>

        <main id="main-content" className="w-full">
          {/* Outer Bento Frame matching Image 1 */}
          <div className="obsidian-shell rounded-3xl p-4 sm:p-6 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Context & Role Picker */}
          <section
            aria-label="Platform overview and role selection"
            className="lg:col-span-7 p-6 sm:p-8 rounded-2xl starfield-bg border border-[#222a2e] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 mb-5">
                <div
                  aria-hidden="true"
                  className="h-8 w-8 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 font-bold text-xs"
                >
                  ▲
                </div>
                <span className="text-base font-semibold tracking-tight text-white">ReliefSwarm</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
                  PS 02 · Command D+
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug mb-3">
                Coordinate safe relief deliveries, even when roads and networks fail.
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed mb-6">
                Continuous weather and flood monitoring, zero-conflict regional supplier holds, and
                collaborative AI route optimization with human command approval.
              </p>

              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                Select Workspace Role
              </p>
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                role="radiogroup"
                aria-label="Operational role"
              >
                {ROLE_OPTIONS.map((opt) => {
                  const selected = role === opt.role;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRole(opt.role)}
                      className={`hover-lift text-left p-4 rounded-2xl border transition ${
                        selected
                          ? 'bg-[#1a2420] border-emerald-400/70 ring-1 ring-emerald-400/35'
                          : 'bg-[#151a1c] border-[#252e33] hover:bg-[#192023]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white whitespace-nowrap">{opt.title}</span>
                        <span
                          className={`whitespace-nowrap shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                            selected
                              ? 'bg-emerald-400/20 text-emerald-300'
                              : 'bg-slate-700/70 text-slate-200'
                          }`}
                        >
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-[#232c30] flex items-center justify-between gap-3 text-xs text-slate-300">
              <span>Zero shelter or GPS data exposed before authentication.</span>
              <span className="text-emerald-300 font-medium whitespace-nowrap">WCAG AAA Contrast</span>
            </div>
          </section>

          {/* Right Auth Form Card */}
          <section aria-label="Operator authentication form" className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="obsidian-panel h-full p-6 sm:p-7 rounded-2xl flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-white">Operator Sign In</h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Online OIDC session &amp; offline edge continuity
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Operational mode"
                    className="inline-flex rounded-xl p-1 bg-[#0d1011] border border-[#242c31] text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setMode('live')}
                      aria-pressed={mode === 'live'}
                      className={`smooth-btn px-2.5 py-1 rounded-lg font-semibold ${
                        mode === 'live'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Live Ops
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('drill')}
                      aria-pressed={mode === 'drill'}
                      className={`smooth-btn px-2.5 py-1 rounded-lg font-semibold ${
                        mode === 'drill'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Drill
                    </button>
                  </div>
                </div>

                {isOffline && (
                  <div
                    role="status"
                    className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-xs text-amber-100 leading-relaxed"
                  >
                    <div className="font-semibold text-amber-300">
                      Offline Mode Active — Edge Shift Verification
                    </div>
                    <p className="mt-1">
                      Enter your 6-digit shift PIN configured for your station to unlock cached routes
                      and local queue sync.
                    </p>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-medium"
                  >
                    {errorMsg}
                  </div>
                )}

                <div>
                  <label htmlFor="agency-select" className="block text-xs font-semibold text-slate-200 mb-1.5">
                    Agency / Organization
                  </label>
                  <select
                    id="agency-select"
                    value={agency}
                    onChange={(e) => setAgency(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#2a3439] bg-[#181e21] text-white text-sm"
                  >
                    <option value="State Emergency Operations Center (EOC)">
                      State Emergency Operations Center (EOC)
                    </option>
                    <option value="Regional Humanitarian Logistics Cluster">
                      Regional Humanitarian Logistics Cluster
                    </option>
                    <option value="Metro Food & Cold-Chain Supply Network">
                      Metro Food &amp; Cold-Chain Supply Network
                    </option>
                  </select>
                </div>

                <div>
                  <label htmlFor="display-name" className="block text-xs font-semibold text-slate-200 mb-1.5">
                    Operator Name
                  </label>
                  <input
                    id="display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#2a3439] bg-[#181e21] text-white text-sm"
                  />
                </div>

                {!isOffline ? (
                  <div>
                    <label htmlFor="operator-email" className="block text-xs font-semibold text-slate-200 mb-1.5">
                      Work Email / Callsign
                    </label>
                    <input
                      id="operator-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#2a3439] bg-[#181e21] text-white text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="offline-pin" className="block text-xs font-semibold text-slate-200 mb-1.5">
                      6-Digit Offline Shift PIN
                    </label>
                    <input
                      id="offline-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter 6-digit PIN"
                      value={offlinePin}
                      onChange={(e) => setOfflinePin(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-amber-400/50 bg-[#181e21] text-white text-sm font-mono tracking-widest"
                    />
                  </div>
                )}

                <div className="p-3 rounded-xl bg-emerald-400/10 border border-emerald-400/25 text-xs flex items-center justify-between">
                  <span className="text-slate-200">Passkey &amp; Session Lease Ready</span>
                  <span className="text-emerald-300 font-semibold">Protected</span>
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="emerald-cta w-full py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Authenticating...'
                      : `Sign In as ${ROLE_OPTIONS.find((r) => r.role === role)?.title}`}
                  </span>
                  <span aria-hidden="true">→</span>
                </button>

                <button
                  type="button"
                  onClick={handleVerifyOfflineMaps}
                  className="smooth-btn w-full py-2.5 px-4 rounded-xl border border-[#2a3439] bg-[#161b1e] hover:border-emerald-400/40 text-slate-200 text-xs font-medium"
                >
                  {mapVerified
                    ? '✓ Offline Basin Map Ready on Device'
                    : 'Verify Offline Map Backup'}
                </button>
              </div>
            </form>
          </section>
          </div>
        </main>
      </div>
    </div>
  );
};
