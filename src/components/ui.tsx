"use client";

import { useApp } from "./AppProvider";

export function Loading() {
  const { t } = useApp();
  return (
    <div className="py-16 text-center text-muted animate-pulse" role="status">
      {t("loading")}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <div className="panel p-4 border-down/50 text-sm">
      <div className="text-down font-semibold">{t("error")}</div>
      <div className="text-muted mt-1 break-all">{message}</div>
      {onRetry && (
        <button className="btn mt-3" onClick={onRetry}>
          {t("retry")}
        </button>
      )}
    </div>
  );
}

export function Change({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined || !Number.isFinite(v)) return <span className="text-muted">—</span>;
  const cls = v > 0.5 ? "text-up" : v < -0.5 ? "text-down" : "text-muted";
  return (
    <span className={cls}>
      {v > 0 ? "+" : ""}
      {v.toFixed(0)}%
    </span>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-xs uppercase tracking-wider text-muted">{label}</div>
      <div className="text-2xl text-gold-bright mt-1 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}
    </div>
  );
}
