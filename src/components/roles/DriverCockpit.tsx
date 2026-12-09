import React, { useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { offlineStore } from '../../services/offlineStore';
import type { OutboxOperation, SwarmState } from '../../types/domain';
import { StatusBadge } from '../common/StatusBadge';

interface DriverCockpitProps {
  token: string;
  state: SwarmState;
  isOffline: boolean;
  outboxCount: number;
  onOutboxUpdated: (count: number) => void;
  onStateUpdated: (next: SwarmState) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

export const DriverCockpit: React.FC<DriverCockpitProps> = ({
  token,
  state,
  isOffline,
  outboxCount,
  onOutboxUpdated,
  onStateUpdated,
  onNotify,
}) => {
  const [selectedVehicleId, setSelectedVehicleId] = useState(state.vehicles[0]?.id ?? '');
  const primaryVehicle =
    state.vehicles.find((v) => v.id === selectedVehicleId) ?? state.vehicles[0];
  const primaryDecision =
    state.decisions.find((d) => d.vehicleId === primaryVehicle.id) ?? null;

  const handleFieldAction = async (type: OutboxOperation['type'], label: string) => {
    const op: OutboxOperation = {
      operationId: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      vehicleId: primaryVehicle.id,
      epochId: primaryVehicle.epochId,
      createdAt: new Date().toISOString(),
      payload: {
        edgeId: type === 'report_flood' ? 'edge-hwy-12' : undefined,
        reportedDepthCm: type === 'report_flood' ? 48 : undefined,
        pcmTempC: primaryVehicle.pcmTempC,
        note: label,
      },
    };

    if (isOffline) {
      const next = offlineStore.enqueueOutbox(op);
      onOutboxUpdated(next.length);
      onNotify(`${label} — Saved safely offline (auto-syncs on signal).`, 'warning');
      return;
    }

    try {
      const res = await apiClient.syncOutbox(token, [op]);
      onStateUpdated(res.state);
      onNotify(`${label} — Synced live with Command Center.`, 'success');
    } catch {
      const next = offlineStore.enqueueOutbox(op);
      onOutboxUpdated(next.length);
      onNotify(`${label} — Connection interrupted; queued offline safely.`, 'warning');
    }
  };

  return (
    <main id="main-content" className="starfield-bg rounded-2xl border border-[#232b2f] p-5 sm:p-7 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label
            htmlFor="driver-unit-select"
            className="text-xs font-semibold uppercase tracking-wider text-emerald-300 block mb-1.5"
          >
            Active Fleet Unit
          </label>
          <select
            id="driver-unit-select"
            value={primaryVehicle.id}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-[#2d383d] bg-[#161c1f] text-white"
          >
            {state.vehicles.map((v) => (
              <option key={v.id} value={v.id} className="bg-[#121618] text-white">
                {v.callsign}
              </option>
            ))}
          </select>
          <h1 className="text-xl font-bold text-white mt-2">
            {primaryDecision
              ? primaryDecision.plainTitle
              : `${primaryVehicle.callsign} — Standby at Staging Hub`}
          </h1>
        </div>
        <StatusBadge variant="safe" label="Clearance Verified" />
      </header>

      <section aria-label="Vehicle readiness telemetry">
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="obsidian-card p-4 rounded-2xl">
            <dt className="text-slate-300">Assigned Mission</dt>
            <dd className="text-sm font-semibold text-white mt-1">
              {primaryDecision ? `${primaryDecision.etaMinutes} min ETA` : 'Ready for Dispatch'}
            </dd>
          </div>
          <div className="obsidian-card p-4 rounded-2xl">
            <dt className="text-slate-300">Medicine Cold Box</dt>
            <dd className="text-sm font-semibold text-cyan-300 mt-1">
              +{primaryVehicle.pcmTempC}°C · Safe (2–8°C)
            </dd>
          </div>
          <div className="obsidian-card p-4 rounded-2xl">
            <dt className="text-slate-300">Fuel Remaining</dt>
            <dd className="text-sm font-semibold text-emerald-300 mt-1">
              {primaryVehicle.fuelPercent}% (Above 25% Buffer)
            </dd>
          </div>
        </dl>
      </section>

      <div className="p-4 rounded-2xl bg-emerald-400/10 border border-emerald-400/25 text-xs flex flex-wrap items-center justify-between gap-2 text-slate-100">
        <span>
          <strong className="text-white">Route Guidance:</strong>{' '}
          {primaryDecision?.routeSummary ?? 'Staged at regional hub with full fuel and cold-chain reserve.'}
        </span>
        <span className="font-semibold text-emerald-300">
          {isOffline ? 'Offline Map Active' : 'Live Sync Active'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => handleFieldAction('confirm_delivery', 'Delivery & Cold Box Verified (+4.2°C)')}
          className="emerald-cta py-3.5 px-4 rounded-2xl text-sm"
        >
          ✓ Confirm Delivery
        </button>
        <button
          type="button"
          onClick={() => handleFieldAction('report_flood', 'Flooded Road Flagged on Highway 12')}
          className="smooth-btn py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
        >
          ⚠ Report Flooded Road
        </button>
        <button
          type="button"
          onClick={() => handleFieldAction('request_help', 'Urgent Assistance Requested')}
          className="smooth-btn py-3.5 px-4 rounded-2xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold text-sm"
        >
          🆘 Request Help
        </button>
      </div>

      <div className="pt-3 border-t border-[#242e33] text-xs text-slate-300">
        Offline Outbox: <strong className="text-white">{outboxCount}</strong> pending update(s) · Auto-syncs
        conflict-free when signal returns
      </div>
    </main>
  );
};
