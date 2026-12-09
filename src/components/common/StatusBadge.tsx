import React from 'react';

export type BadgeVariant = 'safe' | 'caution' | 'critical' | 'cold' | 'info';

interface StatusBadgeProps {
  variant: BadgeVariant;
  label: string;
  title?: string;
}

const STYLES: Record<BadgeVariant, { classes: string; symbol: string }> = {
  safe: {
    classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
    symbol: '●',
  },
  caution: {
    classes: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
    symbol: '◆',
  },
  critical: {
    classes: 'bg-rose-500/15 text-rose-200 border-rose-400/40',
    symbol: '▲',
  },
  cold: {
    classes: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
    symbol: '❄',
  },
  info: {
    classes: 'bg-emerald-500/10 text-slate-200 border-slate-500/40',
    symbol: '■',
  },
};

/**
 * Accessible status pill enforcing "Never Color Alone" via geometric icon + high-contrast label.
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ variant, label, title }) => {
  const cfg = STYLES[variant];
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 ${cfg.classes} ${
        title ? 'cursor-help' : ''
      }`}
    >
      <span aria-hidden="true">{cfg.symbol}</span>
      <span>{label}</span>
    </span>
  );
};
