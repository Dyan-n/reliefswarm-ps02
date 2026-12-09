import React from 'react';
import { apiClient } from '../../services/apiClient';
import type { Role, SwarmState } from '../../types/domain';
import { StatusBadge } from '../common/StatusBadge';

interface SupplierPortalProps {
  token: string;
  state: SwarmState;
  role: Role;
  onStateUpdated: (next: SwarmState) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'success') => void;
}

export const SupplierPortal: React.FC<SupplierPortalProps> = ({
  token,
  state,
  role,
  onStateUpdated,
  onNotify,
}) => {
  const canCommit = role === 'supplier' || role === 'commander';

  const handleCommit = async (leaseId: string) => {
    try {
      const next = await apiClient.commitSupplierLease(token, leaseId);
      onStateUpdated(next);
      onNotify('Supplies locked exclusively for assigned pickup.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to lock lease', 'warning');
    }
  };

  return (
    <main id="main-content" className="starfield-bg rounded-2xl border border-[#232b2f] p-5 sm:p-7 space-y-5">
      <header>
        <h1 className="text-lg sm:text-xl font-bold text-white">Regional Supplier &amp; Cold-Chain Portal</h1>
        <p className="text-xs text-slate-300 mt-0.5">
          Atomic split-order holds prevent double-booking across regional hubs
        </p>
      </header>

      <section aria-label="Regional depot inventory" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.depots.map((depot) => (
          <article key={depot.id} className="obsidian-card hover-lift p-5 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">{depot.name}</h2>
              <StatusBadge variant="cold" label={`Cold Room: +${depot.coldRoomTempC}°C`} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#111517] border border-[#242e33]">
                <div className="text-slate-300">Water Free</div>
                <div className="font-semibold text-sm text-white">
                  {depot.available.waterLiters - depot.reserved.waterLiters} L
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#111517] border border-[#242e33]">
                <div className="text-slate-300">2–8°C Medical</div>
                <div className="font-semibold text-sm text-white">
                  {depot.available.medicalColdKits - depot.reserved.medicalColdKits} kits
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-300">
              Earliest Expiry (FEFO):{' '}
              <strong className="text-emerald-300">{depot.batches[0]?.batchId}</strong> (
              {depot.batches[0]?.expiryHoursRemaining}h remaining)
            </div>
          </article>
        ))}
      </section>

      <section aria-label="Active stock hold requests" className="obsidian-card p-5 rounded-2xl space-y-3">
        <h2 className="text-sm font-bold text-white">Atomic Stock Hold Queue</h2>
        {state.leases.length === 0 ? (
          <p className="text-xs text-slate-300">No pending reservations.</p>
        ) : (
          <div className="space-y-2.5">
            {state.leases.map((lease) => {
              const committed = lease.status === 'committed';
              return (
                <div
                  key={lease.id}
                  className="p-3.5 rounded-xl border border-[#263035] bg-[#121618] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-emerald-300">
                      {lease.depotName} · {lease.id}
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {lease.items.waterLiters}L Water · {lease.items.foodKcalUnits} Meals ·{' '}
                      {lease.items.medicalColdKits} Cold-Chain Kits
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={committed || !canCommit}
                    title={!canCommit ? 'Requires Regional Supplier or Command Lead role' : undefined}
                    onClick={() => handleCommit(lease.id)}
                    className={`px-4 py-2 rounded-xl text-xs ${
                      committed
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35 font-semibold cursor-default'
                        : 'emerald-cta disabled:opacity-45'
                    }`}
                  >
                    {committed ? '✓ Locked for Pickup' : 'Confirm & Lock Stock'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};
