// The shapes the Groundtruth contract publishes. They mirror
// `contracts/groundtruth.py` exactly.

export type ServiceState = 0 | 1 | 2 | 3;
export type CheckStatus = "UP" | "DOWN" | "UNVERIFIABLE";
export type Attribution = "NONE" | "PROVIDER_FAULT" | "PLANNED" | "UNVERIFIABLE";
export type Verdict = "MEASURED" | "INSUFFICIENT_EVIDENCE";

export interface Policy {
  target_uptime_bps: number;
  credit_bps_per_point: number;
  max_credit_bps: number;
  monthly_fee_wei: number;
  /** The same fee as an exact decimal string; a JSON number cannot hold a
   *  wei amount above 2^53. */
  monthly_fee_wei_str?: string;
  min_checks: number;
  min_coverage_bps: number;
  confirm_failures: number;
  min_interval_seconds: number;
  expected_status: number;
  marker: string;
  json_path: string;
  json_equals: string;
}

export interface Service {
  id: number;
  name: string;
  url: string;
  status_url: string;
  owner: string;
  policy: Policy;
  state: ServiceState;
  verdict: Verdict;
  created_at: number;
  last_check_at: number;
  fail_streak: number;
  breach_count: number;
  checks_total: number;
  checks_up: number;
  checks_fault: number;
  checks_planned: number;
  checks_unverifiable: number;
  uptime_bps: number;
  coverage_bps: number;
  credit_bps: number;
  credit_amount_wei: number;
  /** The same amount as an exact decimal string; a JSON number cannot hold a
   *  wei amount above 2^53. */
  credit_amount_wei_str?: string;
  retired: boolean;
}

export interface Check {
  id: number;
  service_id: number;
  ts: number;
  status: CheckStatus;
  attribution: Attribution;
  reason: string;
  quote: string;
  incident_id: string;
  source_url: string;
  caller: string;
  state: ServiceState;
}

/** The summary form of a service, as published by `get_services()`. */
export interface ServiceSummary {
  id: number;
  name: string;
  state: ServiceState;
  verdict: Verdict;
  uptime_bps: number;
  coverage_bps: number;
  checks_total: number;
  last_check_at: number;
  owner: string;
  retired: boolean;
}

export const STATE_NAMES: Record<ServiceState, string> = {
  0: "UNKNOWN",
  1: "HEALTHY",
  2: "WARNING",
  3: "BREACHED",
};

export const STATE_GLYPHS: Record<ServiceState, string> = {
  0: "—",
  1: "✓",
  2: "▲",
  3: "✕",
};

export const STATE_DESCRIPTIONS: Record<ServiceState, string> = {
  0: "No conclusive check yet. The service state is unknown, not good.",
  1: "The last conclusive check passed and no failure is outstanding.",
  2: "A failure or an unverifiable result was seen but the SLA has not been breached yet.",
  3: "Consecutive provider faults reached the policy's confirmation threshold.",
};
