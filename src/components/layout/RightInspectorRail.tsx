import React, { useState } from 'react';
import type { OperationalMode, Role, SwarmState } from '../../types/domain';

interface RightInspectorRailProps {
  state: SwarmState;
  role: Role;
  mode: OperationalMode;
  isOffline: boolean;
  onRefreshWeather: () => void;
  onTestSpoof: () => void;
  onToggleOffline: () => void;
  onToggleMode: () => void;
  onCommitLease: (leaseId: string) => void;
}

export const RightInspectorRail: React.FC<RightInspectorRailProps> = ({
  state,
  role,
  mode,
  isOffline,
  onRefreshWeather,
  onTestSpoof,
  onToggleOffline,
  onToggleMode,
  onCommitLease,
}) => {
  const [tab, setTab] = useState<'swarm' | 'supplies'>('swarm');
  const [basinExpanded, setBasinExpanded] = useState(true);
  const canCommit = role === 'supplier' || role === 'commander';

  return (
    <aside
      aria-label="AI module, corridors, and live sensor switches"
      className="obsidian-panel rounded-2xl p-4 flex flex-col justify-between gap-4"
    >
      <div className="space-y-4">
        {/* AI Module Header & Gemini Model Badge */}
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-white">AI Module</h2>
          <div className="px-3 py-2 rounded-xl bg-emerald-400/15 border border-emerald-400/35 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden="true">⚡</span>
              <span>Gemini 3.5 Flash</span>
            </span>
            <span className="text-slate-200 font-medium whitespace-nowrap">Verified</span>
          </div>
        </div>

        {/* 2-Tab Bar matching Image 1 (SWARM | SUPPLIES) */}
        <div role="tablist" aria-label="Inspector views" className="grid grid-cols-2 border-b border-[#252f34] text-xs font-semibold">
          <button
            id="tab-corridors"
            type="button"
            role="tab"
            aria-selected={tab === 'swarm'}
            aria-controls="inspector-tabpanel"
            onClick={() => setTab('swarm')}
            className={`py-2 text-center border-b-2 transition ${
              tab === 'swarm'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            CORRIDORS
          </button>
          <button
            id="tab-supplies"
            type="button"
            role="tab"
            aria-selected={tab === 'supplies'}
            aria-controls="inspector-tabpanel"
            onClick={() => setTab('supplies')}
            className={`py-2 text-center border-b-2 transition ${
              tab === 'supplies'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            SUPPLIES
          </button>
        </div>

        <div
          id="inspector-tabpanel"
          role="tabpanel"
          aria-labelledby={tab === 'swarm' ? 'tab-corridors' : 'tab-supplies'}
        >
        {tab === 'swarm' ? (
          <div className="space-y-3 text-xs">
            <p className="text-slate-300 leading-relaxed">
              Specialized agents monitor rivers, reserve regional stock, and validate safe routes continuously.
            </p>

            {/* Hierarchical Active Basin Tree matching Image 1 "Your Projects" */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-white">Active Basin</h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-400/20 text-emerald-300 font-semibold">
                  Live
                </span>
              </div>

              <div className="rounded-xl bg-[#161c1f] border border-[#252f34] p-2.5 space-y-2">
                <button
                  type="button"
                  aria-expanded={basinExpanded}
                  onClick={() => setBasinExpanded((v) => !v)}
                  className="w-full flex items-center justify-between font-semibold text-white text-left"
                >
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                    <span>South Basin Flood</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    {basinExpanded ? '▾' : '▸'}
                  </span>
                </button>

                {basinExpanded && (
                  <ul className="pl-4 border-l border-[#2a3439] space-y-1.5 text-slate-300">
                    {state.shelters.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{s.name.split(' ')[0]} ({s.population})</span>
                        <span className="text-amber-300 font-medium shrink-0">
                          {s.isolatedByRoad ? 'Relay' : `${s.deprivationHours}h`}
                        </span>
                      </li>
                    ))}
                    {state.edges
                      .filter((e) => e.status === 'closed')
                      .map((e) => (
                        <li key={e.id} className="flex items-center justify-between gap-2 text-rose-300">
                          <span className="truncate">{e.name}</span>
                          <span className="font-semibold shrink-0">Closed</span>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 text-xs">
            {state.depots.map((d) => (
              <div key={d.id} className="p-3 rounded-xl bg-[#161c1f] border border-[#252f34] space-y-1">
                <div className="font-semibold text-white flex items-center justify-between">
                  <span className="truncate">{d.name.split('(')[0].trim()}</span>
                  <span className="text-cyan-300">+{d.coldRoomTempC}°C</span>
                </div>
                <div className="text-slate-300">
                  Water: {d.available.waterLiters - d.reserved.waterLiters}L free · Meds:{' '}
                  {d.available.medicalColdKits - d.reserved.medicalColdKits} kits
                </div>
              </div>
            ))}

            {state.leases.slice(0, 3).map((lease) => (
              <div key={lease.id} className="p-2.5 rounded-xl bg-[#161c1f] border border-[#252f34] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-white truncate">{lease.depotName.split(' ')[0]} Hold</div>
                  <div className="text-slate-300">{lease.items.waterLiters}L · {lease.items.medicalColdKits} meds</div>
                </div>
                <button
                  type="button"
                  disabled={lease.status === 'committed' || !canCommit}
                  onClick={() => onCommitLease(lease.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold shrink-0 ${
                    lease.status === 'committed'
                      ? 'bg-emerald-400/20 text-emerald-300'
                      : 'bg-emerald-400 text-slate-950 disabled:opacity-45'
                  }`}
                >
                  {lease.status === 'committed' ? 'Locked' : 'Lock'}
                </button>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Live Feed & Guardrail Switches (Exact Image 1 Bottom-Right Toggle List) */}
      <section aria-label="Integrate feeds and safety guards" className="space-y-2.5 pt-3 border-t border-[#222b2f]">
        <h2 className="text-xs font-semibold text-white">Integrate Feeds &amp; Guards</h2>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#161c1f] border border-[#222b2f]">
            <div>
              <div className="font-semibold text-white">Open-Meteo Weather</div>
              <div className="text-slate-300">
                {state.weather.precipitationMmHr} mm/h · {state.weather.riverDischargeM3s} m³/s
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.weather.source === 'open_meteo_live'}
              aria-label="Sync Open-Meteo live weather feed"
              onClick={onRefreshWeather}
              className={`w-10 h-5 rounded-full p-0.5 transition flex items-center ${
                state.weather.source === 'open_meteo_live' ? 'bg-emerald-400 justify-end' : 'bg-slate-600 justify-start'
              }`}
            >
              <span className="h-4 w-4 rounded-full bg-slate-950 shadow" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#161c1f] border border-[#222b2f]">
            <div>
              <div className="font-semibold text-white">Bayesian Anti-Spoof</div>
              <div className="text-slate-300">Withholds fake road cuts</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={true}
              aria-label="Test Bayesian anti-spoof crowd alert filter"
              onClick={onTestSpoof}
              className="w-10 h-5 rounded-full p-0.5 bg-emerald-400 flex items-center justify-end transition"
            >
              <span className="h-4 w-4 rounded-full bg-slate-950 shadow" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#161c1f] border border-[#222b2f]">
            <div>
              <div className="font-semibold text-white">Offline Blackout Sim</div>
              <div className="text-slate-300">CRDT local edge queue</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isOffline}
              aria-label="Toggle offline blackout mode"
              onClick={onToggleOffline}
              className={`w-10 h-5 rounded-full p-0.5 transition flex items-center ${
                isOffline ? 'bg-amber-400 justify-end' : 'bg-slate-600 justify-start'
              }`}
            >
              <span className="h-4 w-4 rounded-full bg-slate-950 shadow" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#161c1f] border border-[#222b2f]">
            <div>
              <div className="font-semibold text-white">Practice Drill Mode</div>
              <div className="text-slate-300">Safe simulation lock</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mode === 'drill'}
              aria-label="Toggle Practice Drill mode"
              onClick={onToggleMode}
              className={`w-10 h-5 rounded-full p-0.5 transition flex items-center ${
                mode === 'drill' ? 'bg-amber-400 justify-end' : 'bg-slate-600 justify-start'
              }`}
            >
              <span className="h-4 w-4 rounded-full bg-slate-950 shadow" />
            </button>
          </div>
        </div>
      </section>
    </aside>
  );
};
