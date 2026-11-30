// One look for loading, empty and error states across the desktop app.
import { ReactNode } from "react";
import { Icon, type IconName } from "../icons";

/** Spinner panel. Text is announced politely. */
export function LoadingState({ label = "Loading your next adventure…", compact = false }: { label?: string; compact?: boolean }) {
  return (
    <div className={`loading-panel ui-state ui-loading${compact ? " is-compact" : ""}`} role="status" aria-live="polite">
      <span className="loading-indicator" aria-hidden="true" />
      <span className="muted">{label}</span>
    </div>
  );
}

/** Placeholder bars while content loads (use instead of LoadingState inside cards). */
export function Skeleton({ lines = 3, label = "Loading…" }: { lines?: number; label?: string }) {
  return (
    <div className="ui-skeleton" role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: Math.max(1, lines) }, (_, i) => (
        <span key={i} className="ui-skeleton-line" aria-hidden="true" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

/** Error with an optional "Try again". Rendered nothing for an empty message. */
export function ErrorState({ message, retry, title }: { message: string; retry?: () => void; title?: string }) {
  if (!message) return null;
  return (
    <div className="error ui-error" role="alert" aria-live="assertive">
      {title && (
        <p className="ui-error-title">
          <Icon name="warning" size={18} /> {title}
        </p>
      )}
      <p>{message}</p>
      {retry && (
        <button type="button" className="secondary mt-3" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Nothing here yet: icon, title, text and an optional action (link or button). */
export function EmptyState({ icon = "compass", title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state ui-empty">
      <span className="empty-icon" aria-hidden="true">
        <Icon name={icon} size={30} />
      </span>
      <h3 className="font-bold mt-3">{title}</h3>
      {children && <div className="muted mt-2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Inline status line (info / success / warning), announced politely. */
export function StatusMessage({ kind = "info", children }: { kind?: "info" | "success" | "warning"; children: ReactNode }) {
  const icon: IconName = kind === "success" ? "checkCircle" : kind === "warning" ? "warning" : "info";
  return (
    <p className="ui-status" data-kind={kind} role="status" aria-live="polite">
      <Icon name={icon} size={18} /> <span>{children}</span>
    </p>
  );
}
