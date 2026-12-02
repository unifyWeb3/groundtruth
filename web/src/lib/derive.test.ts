// Tests for the browser-side re-derivation.
//
// The console recomputes the contract's published numbers from the raw ledger
// so that a reader can check the arithmetic instead of taking it on trust.
// These tests pin that second implementation to the contract's rules: if the
// contract changes, these have to change with it, and the console will say
// "differs" until they do.
//
//   node --test src/lib/derive.test.ts

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_POLICY, deriveService, describeReason, explainCheck } from "./derive.ts";
import type { Check, Policy } from "./types.ts";

function policy(overrides: Partial<Policy> = {}): Policy {
  return { ...DEFAULT_POLICY, ...overrides };
}

function check(overrides: Partial<Check> = {}): Check {
  return {
    id: 1,
    service_id: 1,
    ts: 1_700_000_000,
    status: "UP",
    attribution: "NONE",
    reason: "OK",
    quote: "",
    incident_id: "",
    source_url: "https://api.example.test/health",
    caller: "0x0",
    state: 1,
    ...overrides,
  };
}

describe("deriveService", () => {
  it("reports an empty history as no evidence at all", () => {
    const derived = deriveService([], policy());
    assert.equal(derived.total, 0);
    assert.equal(derived.uptimeBps, 0);
    assert.equal(derived.coverageBps, 0);
    assert.equal(derived.enoughEvidence, false);
    assert.equal(derived.verdict, "INSUFFICIENT_EVIDENCE");
    assert.equal(derived.creditBps, 0);
    assert.equal(derived.state, 0);
  });

  it("counts a passing check as a billable check", () => {
    const derived = deriveService([check()], policy());
    assert.equal(derived.up, 1);
    assert.equal(derived.billable, 1);
    assert.equal(derived.uptimeBps, 10_000);
    assert.equal(derived.state, 1);
  });

  it("counts a provider fault against uptime", () => {
    const derived = deriveService(
      [check({ id: 1, status: "DOWN", attribution: "PROVIDER_FAULT", reason: "HTTP_503" })],
      policy(),
    );
    assert.equal(derived.fault, 1);
    assert.equal(derived.billable, 1);
    assert.equal(derived.uptimeBps, 0);
    // One failure is a warning, not a breach.
    assert.equal(derived.state, 2);
    assert.equal(derived.breachCount, 0);
  });

  it("breaches after the confirmation threshold is reached", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "DOWN", attribution: "PROVIDER_FAULT" }),
        check({ id: 2, status: "DOWN", attribution: "PROVIDER_FAULT" }),
      ],
      policy({ confirm_failures: 2 }),
    );
    assert.equal(derived.failStreak, 2);
    assert.equal(derived.breachCount, 1);
    assert.equal(derived.state, 3);
  });

  it("resets the failure streak when a check passes again", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "DOWN", attribution: "PROVIDER_FAULT" }),
        check({ id: 2, status: "UP" }),
        check({ id: 3, status: "DOWN", attribution: "PROVIDER_FAULT" }),
      ],
      policy({ confirm_failures: 2 }),
    );
    assert.equal(derived.failStreak, 1);
    assert.equal(derived.breachCount, 0);
    assert.equal(derived.state, 2);
  });

  it("keeps planned maintenance out of the uptime numerator but inside the denominator", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "UP" }),
        check({ id: 2, status: "DOWN", attribution: "PLANNED" }),
      ],
      policy(),
    );
    assert.equal(derived.planned, 1);
    assert.equal(derived.billable, 2);
    assert.equal(derived.uptimeBps, 5_000);
    assert.equal(derived.fault, 0);
  });

  it("counts an unverifiable result against coverage, not against uptime", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "UP" }),
        check({ id: 2, status: "UNVERIFIABLE", reason: "FETCH_FAILED" }),
      ],
      policy(),
    );
    assert.equal(derived.unverifiable, 1);
    assert.equal(derived.billable, 1);
    assert.equal(derived.uptimeBps, 10_000);
    assert.equal(derived.coverageBps, 5_000);
  });

  it("publishes no verdict while the coverage is below the policy minimum", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "UP" }),
        check({ id: 2, status: "UNVERIFIABLE", reason: "FETCH_FAILED" }),
      ],
      policy({ min_checks: 2, min_coverage_bps: 8_000 }),
    );
    assert.equal(derived.enoughEvidence, false);
    assert.equal(derived.verdict, "INSUFFICIENT_EVIDENCE");
    assert.equal(derived.creditBps, 0);
  });

  it("publishes no verdict before the minimum number of checks", () => {
    const derived = deriveService([check()], policy({ min_checks: 3 }));
    assert.equal(derived.enoughEvidence, false);
    assert.equal(derived.verdict, "INSUFFICIENT_EVIDENCE");
  });

  it("counts only conclusive checks towards the minimum number of checks", () => {
    // One check that passed and one that could not be reached: the second is
    // not a measurement of the service, so the minimum of two is not met.
    const derived = deriveService(
      [
        check({ id: 1, status: "UP" }),
        check({ id: 2, status: "UNVERIFIABLE", reason: "FETCH_FAILED" }),
      ],
      policy({ min_checks: 2, min_coverage_bps: 0 }),
    );
    assert.equal(derived.total, 2);
    assert.equal(derived.conclusive, 1);
    assert.equal(derived.billable, 1);
    assert.equal(derived.enoughEvidence, false);
    assert.equal(derived.verdict, "INSUFFICIENT_EVIDENCE");
  });

  it("does not count an unattributable failure towards the minimum", () => {
    const derived = deriveService(
      [
        check({ id: 1, status: "UP" }),
        check({
          id: 2,
          status: "DOWN",
          attribution: "UNVERIFIABLE",
          reason: "HTTP_503|NO_STATUS_FEED",
        }),
      ],
      policy({ min_checks: 2, min_coverage_bps: 0 }),
    );
    assert.equal(derived.fault, 0);
    assert.equal(derived.unverifiable, 1);
    assert.equal(derived.conclusive, 1);
    assert.equal(derived.enoughEvidence, false);
  });

  it("computes the service credit from the shortfall, capped", () => {
    const derived = deriveService(
      [check({ id: 1, status: "DOWN", attribution: "PROVIDER_FAULT" })],
      policy({
        min_checks: 1,
        target_uptime_bps: 9_990,
        credit_bps_per_point: 1_000,
        max_credit_bps: 3_000,
        monthly_fee_wei: 1_000_000,
      }),
    );
    // A 9.990 point shortfall at 1000 bps per point is 9990 bps, capped at 3000.
    assert.equal(derived.creditBps, 3_000);
    assert.equal(derived.creditAmountWei, "300000");
  });

  it("computes the credit amount exactly for a fee above 2^53", () => {
    // A JSON number cannot hold a wei amount above 2^53, so the fee is
    // published as a string and the arithmetic is done with BigInt.
    const fee = 2 ** 53 + 1;
    const derived = deriveService(
      [check({ id: 1, status: "DOWN", attribution: "PROVIDER_FAULT" })],
      policy({
        min_checks: 1,
        target_uptime_bps: 9_990,
        credit_bps_per_point: 1_000,
        max_credit_bps: 3_000,
        monthly_fee_wei: 0,
        monthly_fee_wei_str: String(fee),
      }),
    );
    assert.equal(derived.creditBps, 3_000);
    assert.equal(derived.creditAmountWei, String((BigInt(fee) * 3000n) / 10000n));
  });

  it("gives no credit when the target is met", () => {
    const derived = deriveService([check()], policy({ min_checks: 1 }));
    assert.equal(derived.creditBps, 0);
    assert.equal(derived.creditAmountWei, "0");
  });

  it("reads the history in ledger order whatever order it arrives in", () => {
    const records = [
      check({ id: 3, status: "DOWN", attribution: "PROVIDER_FAULT" }),
      check({ id: 1, status: "UP" }),
      check({ id: 2, status: "UP" }),
    ];
    const derived = deriveService(records, policy());
    assert.equal(derived.total, 3);
    assert.equal(derived.up, 2);
    // The failure is the latest record, so the state is a warning.
    assert.equal(derived.state, 2);
  });
});

describe("explainCheck", () => {
  it("shows that a passing check skipped the attribution step", () => {
    const steps = explainCheck(check());
    assert.equal(steps.length, 5);
    const attribution = steps.find((step) => step.key === "attribute");
    assert.equal(attribution?.outcome, "skipped");
  });

  it("shows the quote that was checked for a blamed failure", () => {
    const steps = explainCheck(
      check({
        status: "DOWN",
        attribution: "PROVIDER_FAULT",
        reason: "HTTP_503|PROVIDER_REPORTS_NO_INCIDENT",
        quote: "All Systems Operational",
      }),
    );
    const attribute = steps.find((step) => step.key === "attribute");
    assert.equal(attribute?.outcome, "warn");
    assert.match(attribute?.detail ?? "", /All Systems Operational/);
  });

  it("shows that an unverifiable result was not counted against uptime", () => {
    const steps = explainCheck(
      check({ status: "UNVERIFIABLE", reason: "FETCH_FAILED" }),
    );
    const account = steps.find((step) => step.key === "account");
    assert.match(account?.detail ?? "", /coverage/);
  });

  it("describes a reason code in words", () => {
    assert.match(describeReason("HTTP_503|NO_STATUS_FEED"), /incident feed/);
    assert.equal(describeReason(""), "no reason recorded");
  });

  it("shows that a failure with no feed was not blamed on anybody", () => {
    const steps = explainCheck(
      check({
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reason: "HTTP_503|NO_STATUS_FEED",
      }),
    );
    const attribute = steps.find((step) => step.key === "attribute");
    const account = steps.find((step) => step.key === "account");
    assert.equal(attribute?.outcome, "failed");
    assert.match(account?.detail ?? "", /coverage/);
  });

  it("shows that an unattributed failure is not counted against uptime", () => {
    const steps = explainCheck(
      check({
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reason: "HTTP_503|QUOTE_MISSING",
      }),
    );
    const account = steps.find((step) => step.key === "account");
    assert.equal(account?.outcome, "warn");
    assert.match(account?.detail ?? "", /coverage/);
  });
});
