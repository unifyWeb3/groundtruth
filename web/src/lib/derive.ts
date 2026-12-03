// An independent re-implementation of the contract's accounting.
//
// The console recomputes every published number from the raw ledger, in the
// reader's browser, and shows whether the result matches what the contract
// says. This is deliberately a second implementation rather than a display of
// the contract's own numbers: a reader can only trust the published figure if
// somebody checked the arithmetic.
//
// The rules below mirror `contracts/groundtruth.py`:
//   * billable checks   = up + provider faults + planned maintenance
//   * conclusive checks = billable checks (an unattributable failure is not a
//                         measurement of the service)
//   * uptime            = up / billable              (basis points, floored)
//   * coverage          = conclusive / total         (basis points, floored)
//   * enough evidence   = conclusive >= min_checks AND billable > 0
//                         AND coverage >= min_coverage_bps
//   * credit            = min(max_credit_bps,
//                              (target - uptime) * credit_bps_per_point / 100)
//   * credit amount     = monthly_fee_wei * credit_bps / 10000, in exact
//                         integer arithmetic
//   * state machine     = UP -> HEALTHY, fault streak >= confirm_failures -> BREACHED,
//                         one fault -> WARNING, planned -> WARNING, unverifiable -> unchanged

import type { Check, Policy, ServiceState } from "./types.ts";

export interface Derived {
  total: number;
  up: number;
  fault: number;
  planned: number;
  unverifiable: number;
  billable: number;
  conclusive: number;
  uptimeBps: number;
  coverageBps: number;
  enoughEvidence: boolean;
  verdict: "MEASURED" | "INSUFFICIENT_EVIDENCE";
  creditBps: number;
  creditAmountWei: string;
  state: ServiceState;
  failStreak: number;
  breachCount: number;
}

export const DEFAULT_POLICY: Policy = {
  target_uptime_bps: 9990,
  credit_bps_per_point: 1000,
  max_credit_bps: 3000,
  monthly_fee_wei: 0,
  min_checks: 3,
  min_coverage_bps: 8000,
  confirm_failures: 2,
  min_interval_seconds: 60,
  expected_status: 200,
  marker: "",
  json_path: "",
  json_equals: "",
};

export function deriveService(records: Check[], policy: Policy): Derived {
  const ordered = [...records].sort((a, b) => a.id - b.id);

  let up = 0;
  let fault = 0;
  let planned = 0;
  let unverifiable = 0;
  let state: ServiceState = 0;
  let failStreak = 0;
  let breachCount = 0;

  for (const record of ordered) {
    if (record.status === "UP") {
      up += 1;
      failStreak = 0;
      state = 1;
    } else if (record.status === "UNVERIFIABLE") {
      // An unreachable endpoint is not proof of failure: the state is left alone.
      unverifiable += 1;
    } else if (record.attribution === "PROVIDER_FAULT") {
      fault += 1;
      failStreak += 1;
      if (failStreak >= policy.confirm_failures) {
        state = 3;
        breachCount += 1;
      } else {
        state = 2;
      }
    } else if (record.attribution === "PLANNED") {
      planned += 1;
      failStreak = 0;
      state = 2;
    } else {
      // A DOWN that could not be attributed is treated as unverifiable.
      unverifiable += 1;
      state = 2;
    }
  }

  const total = ordered.length;
  const billable = up + fault + planned;
  const conclusive = billable;
  const uptimeBps = billable === 0 ? 0 : Math.floor((up * 10000) / billable);
  const coverageBps = total === 0 ? 0 : Math.floor(((total - unverifiable) * 10000) / total);
  const enoughEvidence =
    conclusive > 0 &&
    conclusive >= policy.min_checks &&
    coverageBps >= policy.min_coverage_bps;

  let creditBps = 0;
  if (enoughEvidence) {
    const shortfall = policy.target_uptime_bps - uptimeBps;
    if (shortfall > 0) {
      creditBps = Math.min(
        policy.max_credit_bps,
        Math.floor((shortfall * policy.credit_bps_per_point) / 100),
      );
    }
  }
  const creditAmountWei = creditAmount(policy, creditBps);

  return {
    total,
    up,
    fault,
    planned,
    unverifiable,
    billable,
    conclusive,
    uptimeBps,
    coverageBps,
    enoughEvidence,
    verdict: enoughEvidence ? "MEASURED" : "INSUFFICIENT_EVIDENCE",
    creditBps,
    creditAmountWei,
    state,
    failStreak,
    breachCount,
  };
}

/**
 * The credit amount in wei, as an exact decimal string.
 *
 * The arithmetic is done with BigInt, because the fee is an amount of wei and
 * a fee above 2^53 does not survive a JavaScript number. The contract
 * publishes the same amount as a string for the same reason.
 */
export function creditAmount(policy: Policy, creditBps: number): string {
  const raw = policy.monthly_fee_wei_str ?? String(policy.monthly_fee_wei ?? 0);
  let fee: bigint;
  try {
    fee = BigInt(raw);
  } catch {
    fee = 0n;
  }
  if (fee < 0n) fee = 0n;
  return ((fee * BigInt(Math.trunc(creditBps))) / 10_000n).toString();
}

export interface PipelineStep {
  key: "fetch" | "derive" | "agree" | "attribute" | "account";
  title: string;
  outcome: "done" | "warn" | "failed" | "skipped";
  detail: string;
}

// The reason codes the contract can produce, in the contract's own vocabulary.
// The contract is the source of truth for this list: a code that the contract
// cannot emit does not belong here, and a code it can emit must not be left
// without a label. `describeReason` falls back to the raw code for anything
// it does not know, so an unknown code is visible rather than hidden.
const REASON_LABELS: Record<string, string> = {
  OK: "the endpoint answered as claimed",
  FETCH_FAILED: "the endpoint could not be reached at all",
  RESPONSE_UNREADABLE: "the response could not be read",
  MARKER_MISSING: "the response did not contain the marker the policy requires",
  JSON_FIELD_MISSING: "the response did not contain the JSON field the policy requires",
  JSON_VALUE_MISMATCH: "the JSON field held a different value than the policy requires",
  NO_STATUS_FEED: "no incident feed was configured, so there was no evidence to blame anybody with",
  PROVIDER_REPORTS_NO_INCIDENT: "the provider publishes that it is operational",
  PLANNED_MAINTENANCE_ANNOUNCED: "the provider published a maintenance window that covers this failure",
  QUOTE_MISSING: "no quote from the feed could be verified, so nothing was accepted",
  QUOTE_CONTAINS_INSTRUCTIONS:
    "the quote carried text addressed to the model, so it was not used as evidence",
  STALE_EVIDENCE: "the evidence the model cited is about another day, so nobody was blamed",
  EVIDENCE_NOT_CURRENT: "the evidence the model cited is about a plan for later, so nobody was blamed",
  EVIDENCE_NOT_LOCATED: "the quote could not be placed in the feed, so nobody was blamed",
  MODEL_UNAVAILABLE: "the model could not be reached, so the failure was left unattributed",
  INVALID_VERDICT: "the model did not answer with a verdict, so the failure was left unattributed",
  UNATTRIBUTED: "the failure could not be attributed",
  UNSPECIFIED: "the model gave no reason code",
  STATUS_FEED_EMPTY: "the incident feed was empty",
  STATUS_FEED_UNAVAILABLE: "the incident feed could not be fetched",
  FEED_CONTAINS_INSTRUCTIONS: "the incident feed contains text addressed to the model, so it was not used",
  CONTRADICTED_BY_PROVIDER_STATUS: "the model and the provider's own status disagreed, so nobody was blamed",
  AMBIGUOUS_PROVIDER_STATUS: "the provider's feed announced both an incident and a maintenance, so nobody was blamed",
  ATTRIBUTION_NOT_CORROBORATED: "the validators could not corroborate the blame, so nobody was blamed",
};

export function describeReason(reason: string): string {
  if (reason === "") return "no reason recorded";
  return reason
    .split("|")
    .map((part) => REASON_LABELS[part] ?? part)
    .join(" — ");
}

/**
 * Turns one check record into the five pipeline steps that produced it, so a
 * reader can see how far the measurement got and where it stopped.
 */
export function explainCheck(record: Check): PipelineStep[] {
  const parts = record.reason.split("|");
  const statusPart = parts[0] ?? "";
  const attributionPart = parts[1] ?? "";

  const fetchStep: PipelineStep = (() => {
    if (statusPart === "FETCH_FAILED" || statusPart === "RESPONSE_UNREADABLE") {
      return {
        key: "fetch",
        title: "Fetch the endpoint",
        outcome: "failed",
        detail: describeReason(statusPart),
      };
    }
    if (statusPart.startsWith("HTTP_")) {
      const code = Number(statusPart.slice(5));
      return {
        key: "fetch",
        title: "Fetch the endpoint",
        outcome: code >= 200 && code < 300 ? "done" : "warn",
        detail: `the endpoint answered HTTP ${code}`,
      };
    }
    return {
      key: "fetch",
      title: "Fetch the endpoint",
      outcome: "done",
      detail: "the endpoint answered with a 2xx status",
    };
  })();

  const deriveStep: PipelineStep = (() => {
    if (statusPart === "MARKER_MISSING") {
      return {
        key: "derive",
        title: "Derive the status",
        outcome: "failed",
        detail: "the response did not contain the marker the policy requires",
      };
    }
    if (statusPart === "JSON_FIELD_MISSING") {
      return {
        key: "derive",
        title: "Derive the status",
        outcome: "failed",
        detail: "the response did not contain the JSON field the policy requires",
      };
    }
    if (statusPart === "JSON_VALUE_MISMATCH") {
      return {
        key: "derive",
        title: "Derive the status",
        outcome: "failed",
        detail: "the JSON field held a different value than the policy requires",
      };
    }
    if (record.status === "UP") {
      return {
        key: "derive",
        title: "Derive the status",
        outcome: "done",
        detail: "the response satisfied the policy's content assertion",
      };
    }
    return {
      key: "derive",
      title: "Derive the status",
      outcome: "warn",
      detail: "the response was a failure; no content assertion could apply",
    };
  })();

  const agreeStep: PipelineStep = {
    key: "agree",
    title: "Validators agree",
    outcome: "done",
    detail:
      "the leader's derivation was put to the equivalence principle and the validators accepted it",
  };

  const attributeStep: PipelineStep = (() => {
    if (record.status !== "DOWN") {
      return {
        key: "attribute",
        title: "Attribute the failure",
        outcome: "skipped",
        detail: "nothing failed, so there is nothing to attribute",
      };
    }
    if (attributionPart === "NO_STATUS_FEED") {
      return {
        key: "attribute",
        title: "Attribute the failure",
        outcome: "failed",
        detail: describeReason(attributionPart),
      };
    }
    if (record.attribution === "PROVIDER_FAULT") {
      return {
        key: "attribute",
        title: "Attribute the failure",
        outcome: "warn",
        detail: record.quote
          ? `the provider's own page says "${truncate(record.quote, 140)}" — no incident was announced`
          : describeReason(attributionPart),
      };
    }
    if (record.attribution === "PLANNED") {
      return {
        key: "attribute",
        title: "Attribute the failure",
        outcome: "done",
        detail: record.quote
          ? `the provider published: "${truncate(record.quote, 140)}"`
          : describeReason(attributionPart),
      };
    }
    return {
      key: "attribute",
      title: "Attribute the failure",
      outcome: "failed",
      detail: describeReason(attributionPart),
    };
  })();

  const accountStep: PipelineStep = (() => {
    if (record.status === "UNVERIFIABLE") {
      return {
        key: "account",
        title: "Account for it",
        outcome: "warn",
        detail: "counted as unverifiable: coverage drops and the SLA state is left untouched",
      };
    }
    if (record.status === "UP") {
      return {
        key: "account",
        title: "Account for it",
        outcome: "done",
        detail: "counted as a successful billable check",
      };
    }
    if (record.attribution === "PLANNED") {
      return {
        key: "account",
        title: "Account for it",
        outcome: "done",
        detail: "counted as billable, but the uptime numerator stays at zero",
      };
    }
    if (record.attribution === "UNVERIFIABLE") {
      return {
        key: "account",
        title: "Account for it",
        outcome: "warn",
        detail:
          "counted against coverage, not against the provider's uptime: nobody could be blamed for it",
      };
    }
    return {
      key: "account",
      title: "Account for it",
      outcome: "failed",
      detail: "counted as a provider fault against the uptime target",
    };
  })();

  return [fetchStep, deriveStep, agreeStep, attributeStep, accountStep];
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}
