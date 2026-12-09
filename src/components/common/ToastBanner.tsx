import React from 'react';

interface ToastBannerProps {
  message: string | null;
  tone?: 'info' | 'warning' | 'success';
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ message, tone = 'info', onDismiss }) => {
  if (!message) return null;

  const borderTone =
    tone === 'warning'
      ? 'border-amber-400/60 bg-slate-900/95 text-amber-100'
      : tone === 'success'
        ? 'border-emerald-400/60 bg-slate-900/95 text-emerald-100'
        : 'border-sky-400/50 bg-slate-900/95 text-slate-100';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-2xl shadow-2xl border backdrop-blur-md flex items-center justify-between gap-3 text-xs font-medium ${borderTone}`}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-white px-1.5 py-0.5 rounded-lg"
      >
        ✕
      </button>
    </div>
  );
};
