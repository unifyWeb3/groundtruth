// One service in full: its policy, the measurement pipeline that produced its
// latest verdict, the ledger of every check, and a way to check the published
// arithmetic without trusting it.

import { useState } from "react";
import { AttributionBadge, Bar, Metric, StateBadge, VerdictBadge } from "../components/Badges.tsx";
import { ErrorNote, Loading, PageHead, useAsync } from "../components/Layout.tsx";
import { fetchChecks, fetchService } from "../lib/client.ts";
import { deriveService, explainCheck, truncate } from "../lib/derive.ts";
import { bpsToPercent, formatTimestamp, relativeTime, weiToGen } from "../lib/format.ts";
import { explorerAddressUrl, currentContractAddress } from "../lib/config.ts";
import type { Check, Service } from "../lib/types.ts";

function Comparison({
  label,
  published,
  derived,
}: {
  label: string;
  published: string | number;
  derived: string | number;
}) {
  const same = String(published) === String(derived);
  return (
    <tr>
      <td>{label}</td>
      <td className="numeric">{published}</td>
      <td className="numeric">{derived}</td>
      <td>
        <span className={`badge ${same ? "badge-healthy" : "badge-breached"}`}>
          <span className="badge-glyph" aria-hidden="true">
            {same ? "✓" : "✕"}
          </span>
          {same ? "match" : "differs"}
        </span>
      </td>
    </tr>
  );
}

export default function ServiceView({ serviceId }: { serviceId: number }) {
  const service = useAsync<Service>(() => fetchService(serviceId), [serviceId]);
  // The history is fetched once the service is known, so the request can ask
  // for exactly as many records as the service has: the derivation needs all
  // of them.
  const checksTotal = service.data?.checks_total ?? 0;
  const checks = useAsync<Check[]>(
    () => fetchChecks(serviceId, Math.max(checksTotal, 1)),
    [serviceId, checksTotal],
  );
  const [showPipeline, setShowPipeline] = useState(true);
  const [showDerivation, setShowDerivation] = useState(false);

  const records = checks.data ?? [];
  const latest = records.length > 0 ? records[0] : null;
  const derived = service.data ? deriveService(records, service.data.policy) : null;

  if (service.loading && !service.data) return <Loading label={`Reading service ${serviceId}`} />;
  if (service.error) return <ErrorNote message={service.error} />;
  if (!service.data) return null;

  const data = service.data;
  const policy = data.policy;

  return (
    <>
      <PageHead
        title={data.name}
        subtitle={
          <>
            <span className="mono">{data.url}</span>
            {data.status_url ? (
              <>
                {" · incident feed "}
                <span className="mono">{data.status_url}</span>
              </>
            ) : (
              " · no incident feed configured"
            )}
          </>
        }
        actions={
          <>
            <a className="button" href={explorerAddressUrl(currentContractAddress())}>
              Contract on the explorer
            </a>
            <a className="button" href="#/">
              Back to the register
            </a>
          </>
        }
      />

      <section className="section">
        <div className="button-row" style={{ marginBottom: "var(--space-4)" }}>
          <StateBadge state={data.state} />
          <VerdictBadge verdict={data.verdict} />
          {data.retired ? <span className="badge badge-neutral">Retired</span> : null}
        </div>
        <div className="metric-grid">
          <Metric
            label="Measured uptime"
            value={data.checks_total === 0 ? "—" : bpsToPercent(data.uptime_bps)}
            note={`target ${bpsToPercent(policy.target_uptime_bps)}`}
          />
          <Metric
            label="Coverage"
            value={data.checks_total === 0 ? "—" : bpsToPercent(data.coverage_bps)}
            note={`minimum ${bpsToPercent(policy.min_coverage_bps)}`}
          />
          <Metric
            label="Service credit"
            value={bpsToPercent(data.credit_bps)}
            note={`${weiToGen(data.credit_amount_wei_str ?? data.credit_amount_wei)} of ${weiToGen(policy.monthly_fee_wei_str ?? policy.monthly_fee_wei)}`}
          />
          <Metric
            label="Checks"
            value={data.checks_total}
            note={`${data.checks_up} up · ${data.checks_fault} fault · ${data.checks_planned} planned · ${data.checks_unverifiable} unverifiable`}
          />
          <Metric
            label="Failure streak"
            value={data.fail_streak}
            note={`${data.breach_count} breach(es) · confirmed after ${policy.confirm_failures}`}
          />
        </div>
      </section>

      {data.checks_total === 0 ? (
        <div className="banner banner-info">
          <p>
            <strong>No measurement yet.</strong> The service is registered but nothing has been
            checked, so the contract publishes no verdict and no credit. That is an honest empty
            state, not a passing grade.
          </p>
        </div>
      ) : null}

      {latest ? (
        <section className="section">
          <div className="button-row" style={{ marginBottom: "var(--space-3)" }}>
            <button
              type="button"
              className="tab"
              aria-selected={showPipeline}
              onClick={() => setShowPipeline((value) => !value)}
            >
              Decision pipeline
            </button>
            <button
              type="button"
              className="tab"
              aria-selected={showDerivation}
              onClick={() => setShowDerivation((value) => !value)}
            >
              Re-derive these numbers
            </button>
          </div>

          {showPipeline ? (
            <div className="card">
              <div className="button-row" style={{ marginBottom: "var(--space-3)" }}>
                <span className="section-title" style={{ margin: 0 }}>
                  Latest check #{latest.id}
                </span>
                <span className="badge badge-neutral">{latest.status}</span>
                <AttributionBadge attribution={latest.attribution} />
                <span className="mono" style={{ color: "var(--ink-faint)" }}>
                  {formatTimestamp(latest.ts)} · {relativeTime(latest.ts)}
                </span>
              </div>
              <div className="pipeline">
                {explainCheck(latest).map((step) => (
                  <div className="pipeline-step" key={step.key} data-outcome={step.outcome}>
                    <span className="pipeline-mark" aria-hidden="true">
                      {step.outcome === "done"
                        ? "✓"
                        : step.outcome === "warn"
                          ? "▲"
                          : step.outcome === "failed"
                            ? "✕"
                            : "—"}
                    </span>
                    <span className="pipeline-title">{step.title}</span>
                    <span className="pipeline-detail">{step.detail}</span>
                  </div>
                ))}
              </div>
              {latest.quote ? (
                <>
                  <p className="section-title" style={{ marginTop: "var(--space-4)" }}>
                    The evidence the validators checked
                  </p>
                  <div className="quote">{latest.quote}</div>
                </>
              ) : null}
              {latest.incident_id ? (
                <p className="page-subtitle" style={{ marginTop: "var(--space-2)" }}>
                  Incident reference: <span className="mono">{latest.incident_id}</span>
                </p>
              ) : null}
              <p className="page-subtitle" style={{ marginTop: "var(--space-2)" }}>
                Reason code: <span className="mono">{latest.reason}</span>
              </p>
            </div>
          ) : null}

          {showDerivation && derived ? (
            <div className="card">
              <p className="page-subtitle">
                The numbers below were recomputed in this browser from the raw ledger, using the same
                rules the contract uses. If the contract's published figures differ from this
                re-derivation, the published figures are wrong.
              </p>
              <div className="table-wrap" style={{ marginTop: "var(--space-3)" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Quantity</th>
                      <th className="numeric">Published</th>
                      <th className="numeric">Re-derived here</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    <Comparison
                      label="Measured uptime"
                      published={`${data.uptime_bps} bps`}
                      derived={`${derived.uptimeBps} bps`}
                    />
                    <Comparison
                      label="Coverage"
                      published={`${data.coverage_bps} bps`}
                      derived={`${derived.coverageBps} bps`}
                    />
                    <Comparison
                      label="Service credit"
                      published={`${data.credit_bps} bps`}
                      derived={`${derived.creditBps} bps`}
                    />
                    <Comparison
                      label="Credit amount"
                      published={`${data.credit_amount_wei_str ?? data.credit_amount_wei} wei`}
                      derived={`${derived.creditAmountWei} wei`}
                    />
                    <Comparison
                      label="Service state"
                      published={data.state}
                      derived={derived.state}
                    />
                    <Comparison
                      label="Failure streak"
                      published={data.fail_streak}
                      derived={derived.failStreak}
                    />
                    <Comparison
                      label="Breaches"
                      published={data.breach_count}
                      derived={derived.breachCount}
                    />
                    <Comparison
                      label="Checks counted"
                      published={data.checks_total}
                      derived={derived.total}
                    />
                    <Comparison
                      label="Verdict"
                      published={data.verdict}
                      derived={derived.verdict}
                    />
                  </tbody>
                </table>
              </div>
              <div className="button-row" style={{ marginTop: "var(--space-3)" }}>
                <div style={{ flex: "1 1 220px" }}>
                  <Bar
                    value={derived.coverageBps / 100}
                    tone={derived.coverageBps >= policy.min_coverage_bps ? "healthy" : "warning"}
                  />
                  <div className="metric-note">
                    Coverage {bpsToPercent(derived.coverageBps)} of the{" "}
                    {bpsToPercent(policy.min_coverage_bps)} the policy requires
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="section">
        <h2 className="section-title">The policy this service is measured against</h2>
        <div className="card">
          <dl className="kv">
            <dt>Expected status</dt>
            <dd>{policy.expected_status}</dd>
            <dt>Content assertion</dt>
            <dd>
              {policy.marker
                ? `marker "${policy.marker}"`
                : policy.json_path
                  ? `${policy.json_path} == "${policy.json_equals}"`
                  : "none: any body with the expected status counts as healthy"}
            </dd>
            <dt>Uptime target</dt>
            <dd>{bpsToPercent(policy.target_uptime_bps)}</dd>
            <dt>Minimum checks</dt>
            <dd>{policy.min_checks} conclusive</dd>
            <dt>Minimum coverage</dt>
            <dd>{bpsToPercent(policy.min_coverage_bps)}</dd>
            <dt>Confirm failures after</dt>
            <dd>{policy.confirm_failures}</dd>
            <dt>Minimum interval</dt>
            <dd>{policy.min_interval_seconds}s</dd>
            <dt>Credit per point</dt>
            <dd>{policy.credit_bps_per_point} bps, capped at {policy.max_credit_bps} bps</dd>
            <dt>Monthly fee</dt>
            <dd>{weiToGen(policy.monthly_fee_wei_str ?? policy.monthly_fee_wei)}</dd>
            <dt>Owner</dt>
            <dd>{data.owner}</dd>
            <dt>Registered</dt>
            <dd>{formatTimestamp(data.created_at)}</dd>
          </dl>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">The ledger</h2>
        {checks.loading && !checks.data ? <Loading label="Reading the ledger" /> : null}
        {checks.error ? <ErrorNote message={checks.error} /> : null}
        {records.length === 0 && !checks.loading ? (
          <div className="empty">
            <h3>No check has been run</h3>
            <p>
              The ledger is empty. Run a check and the validators will fetch the endpoint
              themselves; what they find is what gets recorded.
            </p>
          </div>
        ) : null}
        {records.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="numeric">#</th>
                  <th>When</th>
                  <th>Status</th>
                  <th>Attribution</th>
                  <th>Reason</th>
                  <th>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td className="numeric">{record.id}</td>
                    <td>
                      {formatTimestamp(record.ts)}
                      <div style={{ color: "var(--ink-faint)" }}>{relativeTime(record.ts)}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          record.status === "UP"
                            ? "badge-healthy"
                            : record.status === "DOWN"
                              ? "badge-breached"
                              : "badge-unverifiable"
                        }`}
                      >
                        {record.status}
                      </span>
                    </td>
                    <td>
                      <AttributionBadge attribution={record.attribution} />
                    </td>
                    <td className="mono">{truncate(record.reason, 48)}</td>
                    <td>
                      {record.quote ? (
                        <span className="quote">{truncate(record.quote, 120)}</span>
                      ) : (
                        <span style={{ color: "var(--ink-faint)" }}>-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="section">
        <h2 className="section-title">Where this comes from</h2>
        <div className="card">
          <p className="page-subtitle">
            Every number on this page was read from the contract at{" "}
            <a className="mono" href={explorerAddressUrl(currentContractAddress())}>
              {currentContractAddress()}
            </a>{" "}
            over the public RPC. The transaction that produced each check is in the explorer, and{" "}
            <code>scripts/check-live.mjs</code> in the repository re-derives all of it without a
            wallet.
          </p>
        </div>
      </section>
    </>
  );
}
