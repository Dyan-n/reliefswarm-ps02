import React from 'react';
import type { AuditEntry, AuthPrincipal, Role, Vehicle } from '../../types/domain';

export type NavView = 'command' | 'driver' | 'supplier' | 'audit';

interface LeftNavRailProps {
  principal: AuthPrincipal;
  activeView: NavView;
  searchQuery: string;
  vehicles: Vehicle[];
  auditLog: AuditEntry[];
  isOffline: boolean;
  outboxCount: number;
  onSearchChange: (q: string) => void;
  onSelectView: (view: NavView) => void;
  onChangeRole: (role: Role) => void;
  onSyncOrLock: () => void;
}

const NAV_ITEMS: Array<{ id: NavView; label: string; symbol: string }> = [
  { id: 'command', label: 'Command & Map', symbol: '◈' },
  { id: 'driver', label: 'Driver Cockpit', symbol: '⌖' },
  { id: 'supplier', label: 'Supplier Leases', symbol: '◫' },
  { id: 'audit', label: 'Safety & Audit', symbol: '🛡' },
];

const ROLE_LABELS: Record<Role, string> = {
  commander: 'Command Lead',
  dispatcher: 'Dispatcher',
  driver: 'Field Driver',
  supplier: 'Regional Supplier',
  auditor: 'Safety Auditor',
};

export const LeftNavRail: React.FC<LeftNavRailProps> = ({
  principal,
  activeView,
  searchQuery,
  vehicles,
  auditLog,
  isOffline,
  outboxCount,
  onSearchChange,
  onSelectView,
  onChangeRole,
  onSyncOrLock,
}) => {
  const initials = principal.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside
      aria-label="Primary navigation and incident history"
      className="obsidian-panel rounded-2xl p-4 flex flex-col justify-between gap-4"
    >
      <div className="space-y-4">
        {/* Brand Row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="h-8 w-8 rounded-xl bg-emerald-400/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 font-bold text-xs"
            >
              ▲
            </div>
            <span className="font-semibold text-sm text-white tracking-tight">ReliefSwarm</span>
          </div>
          <button
            type="button"
            onClick={onSyncOrLock}
            title="Lock session and switch operator"
            aria-label="Lock session and return to login"
            className="smooth-btn p-1.5 rounded-lg border border-[#252e33] bg-[#161b1e] text-slate-300 hover:text-white text-xs"
          >
            ⎋
          </button>
        </div>

        {/* Operator Profile Card */}
        <div className="p-2.5 rounded-xl bg-[#171d20] border border-[#242e33] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              aria-hidden="true"
              className="h-8 w-8 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{principal.displayName}</div>
              <label htmlFor="left-role-switch" className="sr-only">
                Active operational role
              </label>
              <select
                id="left-role-switch"
                value={principal.role}
                onChange={(e) => onChangeRole(e.target.value as Role)}
                className="bg-transparent text-xs text-emerald-300 font-medium focus:outline-none cursor-pointer max-w-full"
              >
                {Object.entries(ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k} className="bg-[#121618] text-white">
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Filter Search Input */}
        <div>
          <label htmlFor="sidebar-search" className="sr-only">
            Search shelters, routes, or logs
          </label>
          <input
            id="sidebar-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search routes, shelters..."
            className="w-full px-3 py-2 rounded-xl bg-[#161b1e] border border-[#242d32] text-xs text-white placeholder:text-slate-400"
          />
        </div>

        {/* Features Navigation */}
        <nav aria-label="Workspace views" className="space-y-1">
          <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Features
          </h2>
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectView(item.id)}
                className={`smooth-btn w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left ${
                  active
                    ? 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/35'
                    : 'text-slate-300 hover:bg-[#192023] hover:text-white border border-transparent'
                }`}
              >
                <span aria-hidden="true">{item.symbol}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Recent Operations History */}
        <section aria-label="Recent audit events" className="space-y-1.5 pt-1">
          <h2 className="px-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Events
          </h2>
          <ul className="space-y-1 text-xs">
            {auditLog.slice(0, 4).map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => onSelectView('audit')}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-slate-300 hover:bg-[#192023] hover:text-white truncate transition"
                  title={entry.summary}
                >
                  [{entry.standardTag}] {entry.summary}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Bottom Fleet & Edge Sync Card (Image-1 signature bottom-left glow card) */}
      <section aria-label="Fleet readiness summary" className="invite-glow-card rounded-2xl p-4 text-center space-y-2.5">
        <div className="flex justify-center -space-x-2" aria-hidden="true">
          {vehicles.slice(0, 4).map((v, idx) => (
            <span
              key={v.id}
              className="h-7 w-7 rounded-full border-2 border-[#161b1d] bg-slate-800 text-white text-xs font-semibold flex items-center justify-center"
            >
              {idx === 0 ? 'T7' : idx === 1 ? '4x' : idx === 2 ? 'B2' : 'D1'}
            </span>
          ))}
        </div>
        <div>
          <h2 className="text-xs font-semibold text-white">
            {isOffline ? `Offline Sync (${outboxCount} queued)` : `${vehicles.length} Fleet Units Ready`}
          </h2>
          <p className="text-xs text-slate-200 mt-0.5 leading-snug">
            All routes keep ≥25% fuel buffer &amp; 2–8°C medical safety
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSelectView('driver')}
          className="smooth-btn w-full py-2 px-3 rounded-full bg-white text-slate-950 font-semibold text-xs hover:bg-slate-100"
        >
          Open Field Cockpit
        </button>
      </section>
    </aside>
  );
};
