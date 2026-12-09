import React, { useState } from 'react';
import type { Role, SwarmDecisionCard } from '../../types/domain';
import { StatusBadge } from '../common/StatusBadge';

interface DecisionCardProps {
  decision: SwarmDecisionCard;
  role: Role;
  onHover: (id: string | null) => void;
  onAction: (id: string, action: 'approve' | 'hold' | 'lock') => void;
}

export const DecisionCard: React.FC<DecisionCardProps> = ({
  decision,
  role,
  onHover,
  onAction,
}) => {
  const [showTechnical, setShowTechnical] = useState(false);

  const canDispatch = role === 'commander' || role === 'dispatcher';
  const isApproved = decision.status === 'approved';

  const badgeVariant = isApproved
    ? 'safe'
    : decision.multiModalLeg
      ? 'cold'
      : decision.severity === 'P1'
        ? 'caution'
        : 'info';

  const badgeLabel = isApproved
    ? 'Approved & Active'
    : decision.multiModalLeg
      ? 'Multi-Modal Relay'
      : 'Route Ready';

  return (
    <article
      onMouseEnter={() => onHover(decision.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(decision.id)}
      onBlur={() => onHover(null)}
      className="obsidian-card hover-lift p-4 rounded-2xl flex flex-col justify-between gap-3"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
          <StatusBadge variant={badgeVariant} label={badgeLabel} />
          <span className="text-xs text-slate-300 font-medium whitespace-nowrap shrink-0">
            {decision.locked ? '🔒 Locked' : `${decision.etaMinutes}m ETA`}
          </span>
        </div>

        <h3 className="text-sm font-semibold text-white leading-snug">{decision.plainTitle}</h3>
        <p className="text-xs text-slate-300 leading-relaxed">{decision.plainSummary}</p>

        <div className="flex flex-wrap gap-1.5 pt-1">
          <StatusBadge
            variant={decision.fuelAfterPercent >= 25 ? 'safe' : 'critical'}
            label={`Fuel ${decision.fuelAfterPercent}%`}
            title="Maintains at least 25% emergency fuel reserve"
          />
          <StatusBadge
            variant={decision.pcmHoldoverPercent <= 75 ? 'cold' : 'critical'}
            label={`Cold Box ${decision.pcmHoldoverPercent}%`}
            title="Keeps 2–8°C medical cargo safely inside passive holdover margin"
          />
        </div>

        {showTechnical && (
          <div
            id={`tech-drawer-${decision.id}`}
            className="mt-2 p-2.5 rounded-xl bg-[#101416] border border-[#293439] text-xs font-mono text-slate-200 space-y-1"
          >
            <div>{decision.routeSummary}</div>
            <div>
              Bayesian P(pass): {decision.technicalDetails.bayesianPassability} · Solve:{' '}
              {decision.technicalDetails.solverTimeMs} ms
            </div>
            <div>
              Deprivation Δ: {decision.socialCostDelta} ·{' '}
              {decision.technicalDetails.feasibilityVerified ? '100% Feasible' : 'Review'}
            </div>
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-[#263035] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canDispatch || isApproved}
            title={
              !canDispatch
                ? 'Requires Command Lead or Dispatcher role'
                : isApproved
                  ? 'Already dispatched'
                  : 'Approve route and commit supply holds'
            }
            onClick={() => onAction(decision.id, 'approve')}
            className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 ${
              isApproved
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35 font-semibold cursor-default'
                : !canDispatch
                  ? 'bg-slate-700/50 text-slate-300 opacity-60 cursor-not-allowed'
                  : 'emerald-cta'
            }`}
          >
            {isApproved ? '✓ Sent to Crew' : '✓ Approve'}
          </button>

          <button
            type="button"
            disabled={!canDispatch}
            title={!canDispatch ? 'Requires Command Lead or Dispatcher role' : 'Lock or unlock route'}
            onClick={() => onAction(decision.id, 'lock')}
            className={`smooth-btn px-2.5 py-1.5 rounded-xl border border-[#2d383d] bg-[#161b1e] text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 ${
              !canDispatch ? 'opacity-50 cursor-not-allowed' : 'hover:border-emerald-400/45'
            }`}
          >
            {decision.locked ? 'Unlock' : 'Lock'}
          </button>
        </div>

        <button
          type="button"
          aria-expanded={showTechnical}
          aria-controls={`tech-drawer-${decision.id}`}
          onClick={() => setShowTechnical((v) => !v)}
          className="text-xs text-emerald-300 hover:underline font-medium"
        >
          {showTechnical ? 'Hide Math' : 'Details'}
        </button>
      </div>
    </article>
  );
};
