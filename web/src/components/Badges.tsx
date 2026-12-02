import type { ReactNode } from "react";
import { STATE_DESCRIPTIONS, STATE_GLYPHS, STATE_NAMES } from "../lib/types.ts";
import type { Attribution, ServiceState, Verdict } from "../lib/types.ts";

const STATE_CLASS: Record<ServiceState, string> = {
  0: "badge-unknown",
  1: "badge-healthy",
  2: "badge-warning",
  3: "badge-breached",
};

/** The four contract states. Colour is never the only cue: there is a label
 *  and a glyph as well. */
export function StateBadge({ state }: { state: ServiceState }) {
  return (
    <span className={`badge ${STATE_CLASS[state]}`} title={STATE_DESCRIPTIONS[state]}>
      <span className="badge-glyph" aria-hidden="true">
        {STATE_GLYPHS[state]}
      </span>
      {STATE_NAMES[state]}
    </span>
  );
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const isMeasured = verdict === "MEASURED";
  return (
    <span
      className={`badge ${isMeasured ? "badge-healthy" : "badge-neutral"}`}
      title={
        isMeasured
          ? "Enough evidence: the published numbers are a measurement."
          : "Not enough evidence yet: the contract publishes no verdict and no credit."
      }
    >
      {isMeasured ? "Measured" : "Not enough evidence"}
    </span>
  );
}

const ATTRIBUTION_CLASS: Record<Attribution, string> = {
  NONE: "badge-neutral",
  PROVIDER_FAULT: "badge-breached",
  PLANNED: "badge-warning",
  UNVERIFIABLE: "badge-unverifiable",
};

const ATTRIBUTION_TEXT: Record<Attribution, string> = {
  NONE: "n/a",
  PROVIDER_FAULT: "Provider fault",
  PLANNED: "Planned",
  UNVERIFIABLE: "Unverifiable",
};

/** How a failure was attributed. "Unverifiable" is deliberately not red: it
 *  means "we could not tell", which must not read as "broken". */
export function AttributionBadge({ attribution }: { attribution: Attribution }) {
  return (
    <span
      className={`badge ${ATTRIBUTION_CLASS[attribution]}`}
      title={
        attribution === "NONE"
          ? "The check passed, so there was nothing to attribute."
          : attribution === "PROVIDER_FAULT"
            ? "The failure counts against the provider."
            : attribution === "PLANNED"
              ? "The provider announced the work in advance, so it is billable but not a fault."
              : "Nobody could confirm what happened. It counts against coverage, not against uptime."
      }
    >
      {ATTRIBUTION_TEXT[attribution]}
    </span>
  );
}

export function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="metric">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      {note ? <div className="metric-note">{note}</div> : null}
    </div>
  );
}

export function Bar({ value, tone }: { value: number; tone?: "healthy" | "warning" | "breached" }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="bar" role="img" aria-label={`${clamped.toFixed(2)} percent`}>
      <div className="bar-fill" data-tone={tone} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
