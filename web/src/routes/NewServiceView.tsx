// Registering a dependency.
//
// The form is deliberately explicit about what the measurement will assert:
// which status code counts as healthy, what the body has to contain, and what
// the SLA is. A policy that is not written down cannot be enforced later, so
// the contract refuses to register one that is missing pieces.

import { useState } from "react";
import { PageHead } from "../components/Layout.tsx";
import { submitWrite } from "../lib/client.ts";
import type { WriteOutcome } from "../lib/client.ts";
import { explorerTxUrl } from "../lib/config.ts";

interface FormState {
  name: string;
  url: string;
  statusUrl: string;
  expectedStatus: string;
  marker: string;
  jsonPath: string;
  jsonEquals: string;
  targetUptimeBps: string;
  minChecks: string;
  minCoverageBps: string;
  confirmFailures: string;
  minIntervalSeconds: string;
  creditBpsPerPoint: string;
  maxCreditBps: string;
  monthlyFeeWei: string;
}

const INITIAL: FormState = {
  name: "",
  url: "",
  statusUrl: "",
  expectedStatus: "200",
  marker: "",
  jsonPath: "",
  jsonEquals: "",
  targetUptimeBps: "9990",
  minChecks: "3",
  minCoverageBps: "8000",
  confirmFailures: "2",
  minIntervalSeconds: "60",
  creditBpsPerPoint: "1000",
  maxCreditBps: "3000",
  monthlyFeeWei: "0",
};

function buildPolicy(form: FormState): string {
  return JSON.stringify({
    target_uptime_bps: Number(form.targetUptimeBps),
    credit_bps_per_point: Number(form.creditBpsPerPoint),
    max_credit_bps: Number(form.maxCreditBps),
    monthly_fee_wei: form.monthlyFeeWei.trim() === "" ? "0" : form.monthlyFeeWei.trim(),
    min_checks: Number(form.minChecks),
    min_coverage_bps: Number(form.minCoverageBps),
    confirm_failures: Number(form.confirmFailures),
    min_interval_seconds: Number(form.minIntervalSeconds),
    expected_status: Number(form.expectedStatus),
    marker: form.marker,
    json_path: form.jsonPath,
    json_equals: form.jsonEquals,
  });
}

function validate(form: FormState): string | null {
  if (form.name.trim().length < 3) return "The name needs at least 3 characters.";
  if (!form.url.startsWith("https://")) return "The endpoint must be an https:// URL.";
  if (form.statusUrl.trim() !== "" && !form.statusUrl.startsWith("https://")) {
    return "The incident feed must be an https:// URL.";
  }
  if (form.jsonEquals.trim() !== "" && form.jsonPath.trim() === "") {
    return "A JSON value needs the JSON path it is compared at.";
  }
  const status = Number(form.expectedStatus);
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    return "The expected status has to be an HTTP status code between 100 and 599.";
  }
  return null;
}

export default function NewServiceView({
  account,
  onConnect,
}: {
  account: string | null;
  onConnect: () => void;
}) {
  const [form, setForm] = useState<FormState>(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<WriteOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (key: keyof FormState) => (event: { target: { value: string } }) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
  };

  async function submit() {
    const problem = validate(form);
    if (problem) {
      setError(problem);
      return;
    }
    if (!account) {
      setError("Connect a wallet first: the transaction has to be signed by the account that owns the registration.");
      return;
    }
    setError(null);
    setBusy(true);
    const result = await submitWrite(
      account,
      "register_service",
      [form.name.trim(), form.url.trim(), form.statusUrl.trim(), buildPolicy(form)],
      setOutcome,
    );
    setBusy(false);
    if (result.phase === "finalized" && result.execution === "FINISHED_WITH_RETURN") {
      setForm(INITIAL);
    }
  }

  return (
    <>
      <PageHead
        title="Register a dependency"
        subtitle="Name the endpoint you depend on, say what a healthy answer looks like, and write down the SLA it should be held to. The contract stores the policy as given: changing it later means registering a new service, and both histories stay in the ledger."
      />

      {!account ? (
        <div className="banner banner-warn">
          <p>
            <strong>A wallet is needed to register.</strong> Registration is a transaction, so it
            has to be signed. Reading the register and every measurement works without one.
          </p>
          <p>
            <button type="button" className="button" onClick={onConnect}>
              Connect a wallet
            </button>
          </p>
        </div>
      ) : (
        <div className="banner banner-info">
          <p>
            Registering as <span className="mono">{account}</span>. The service will belong to this
            address, and only this address can retire it.
          </p>
        </div>
      )}

      {error ? (
        <div className="banner banner-error" role="alert">
          <p>{error}</p>
        </div>
      ) : null}

      <section className="section">
        <div className="card">
          <h2 className="section-title">The dependency</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input
                id="name"
                value={form.name}
                onChange={update("name")}
                placeholder="Indexer API"
                maxLength={80}
              />
              <span className="field-hint">3 to 80 characters. This is what other readers see.</span>
            </div>
            <div className="field">
              <label htmlFor="url">Endpoint</label>
              <input
                id="url"
                className="mono"
                value={form.url}
                onChange={update("url")}
                placeholder="https://api.example.com/health"
              />
              <span className="field-hint">Must be https. The validators fetch this themselves.</span>
            </div>
            <div className="field">
              <label htmlFor="statusUrl">Incident feed</label>
              <input
                id="statusUrl"
                className="mono"
                value={form.statusUrl}
                onChange={update("statusUrl")}
                placeholder="https://status.example.com/api/v2/summary.json"
              />
              <span className="field-hint">
                Optional. A Statuspage-compatible feed lets the provider&apos;s own status decide
                the attribution; any other feed is read by the model and bound by a quote.
              </span>
            </div>
            <div className="field">
              <label htmlFor="expectedStatus">Expected status</label>
              <input
                id="expectedStatus"
                className="mono"
                value={form.expectedStatus}
                onChange={update("expectedStatus")}
                inputMode="numeric"
              />
              <span className="field-hint">
                The status code a healthy answer has. 404 is a healthy answer if the endpoint is
                supposed to answer 404.
              </span>
            </div>
          </div>

          <h2 className="section-title" style={{ marginTop: "var(--space-5)" }}>
            What a healthy answer has to contain
          </h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="marker">Marker text</label>
              <input
                id="marker"
                className="mono"
                value={form.marker}
                onChange={update("marker")}
                placeholder="healthy"
              />
              <span className="field-hint">
                Optional. The body has to contain this text, case-insensitively.
              </span>
            </div>
            <div className="field">
              <label htmlFor="jsonPath">JSON path</label>
              <input
                id="jsonPath"
                className="mono"
                value={form.jsonPath}
                onChange={update("jsonPath")}
                placeholder="data.status"
              />
              <span className="field-hint">Optional. Dotted path into the JSON body.</span>
            </div>
            <div className="field">
              <label htmlFor="jsonEquals">Expected JSON value</label>
              <input
                id="jsonEquals"
                className="mono"
                value={form.jsonEquals}
                onChange={update("jsonEquals")}
                placeholder="ok"
              />
              <span className="field-hint">Optional. Compared as a string.</span>
            </div>
          </div>

          <h2 className="section-title" style={{ marginTop: "var(--space-5)" }}>
            The SLA it is held to
          </h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="target">Target uptime (bps)</label>
              <input
                id="target"
                className="mono"
                value={form.targetUptimeBps}
                onChange={update("targetUptimeBps")}
                inputMode="numeric"
              />
              <span className="field-hint">9990 bps is 99.90%.</span>
            </div>
            <div className="field">
              <label htmlFor="minChecks">Minimum checks</label>
              <input
                id="minChecks"
                className="mono"
                value={form.minChecks}
                onChange={update("minChecks")}
                inputMode="numeric"
              />
              <span className="field-hint">Below this, no verdict is published.</span>
            </div>
            <div className="field">
              <label htmlFor="minCoverage">Minimum coverage (bps)</label>
              <input
                id="minCoverage"
                className="mono"
                value={form.minCoverageBps}
                onChange={update("minCoverageBps")}
                inputMode="numeric"
              />
              <span className="field-hint">
                How conclusive the checks have to be before a verdict is published.
              </span>
            </div>
            <div className="field">
              <label htmlFor="confirm">Confirm failures after</label>
              <input
                id="confirm"
                className="mono"
                value={form.confirmFailures}
                onChange={update("confirmFailures")}
                inputMode="numeric"
              />
              <span className="field-hint">Consecutive provider faults before a breach.</span>
            </div>
            <div className="field">
              <label htmlFor="interval">Minimum interval (seconds)</label>
              <input
                id="interval"
                className="mono"
                value={form.minIntervalSeconds}
                onChange={update("minIntervalSeconds")}
                inputMode="numeric"
              />
              <span className="field-hint">
                The rate limit. It stops a third party from hammering the endpoint.
              </span>
            </div>
            <div className="field">
              <label htmlFor="creditPerPoint">Credit per point (bps)</label>
              <input
                id="creditPerPoint"
                className="mono"
                value={form.creditBpsPerPoint}
                onChange={update("creditBpsPerPoint")}
                inputMode="numeric"
              />
              <span className="field-hint">
                How much of the fee is returned per point of shortfall.
              </span>
            </div>
            <div className="field">
              <label htmlFor="maxCredit">Credit cap (bps)</label>
              <input
                id="maxCredit"
                className="mono"
                value={form.maxCreditBps}
                onChange={update("maxCreditBps")}
                inputMode="numeric"
              />
            </div>
            <div className="field">
              <label htmlFor="fee">Monthly fee (wei)</label>
              <input
                id="fee"
                className="mono"
                value={form.monthlyFeeWei}
                onChange={update("monthlyFeeWei")}
                inputMode="numeric"
              />
              <span className="field-hint">
                The amount the credit is calculated against. No funds move; this is an entitlement
                other contracts can read.
              </span>
            </div>
          </div>

          <div className="button-row" style={{ marginTop: "var(--space-5)" }}>
            <button
              type="button"
              className="button button-primary"
              onClick={submit}
              disabled={busy}
            >
              {busy ? "Waiting for the wallet…" : "Register this dependency"}
            </button>
          </div>
        </div>
      </section>

      {outcome ? (
        <section className="section">
          <h2 className="section-title">Transaction</h2>
          <div className="card">
            <div className="lifecycle">
              <div className="lifecycle-row">
                <span className="lifecycle-key">phase</span>
                <span>{outcome.phase}</span>
              </div>
              <div className="lifecycle-row">
                <span className="lifecycle-key">status</span>
                <span>{outcome.status ?? "-"}</span>
              </div>
              <div className="lifecycle-row">
                <span className="lifecycle-key">execution</span>
                <span>{outcome.execution ?? "-"}</span>
              </div>
              {outcome.hash ? (
                <div className="lifecycle-row">
                  <span className="lifecycle-key">transaction</span>
                  <a className="mono" href={explorerTxUrl(outcome.hash)}>
                    {outcome.hash}
                  </a>
                </div>
              ) : null}
            </div>
            {outcome.message ? (
              <p className="page-subtitle" style={{ marginTop: "var(--space-3)" }}>
                {outcome.message}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}
