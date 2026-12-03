// Re-verifies every recorded Groundtruth transaction and every published number
// from the public RPC, with no keys and no account.
//
//   node scripts/check-live.mjs [--network studionet] [--evidence evidence/live-runs.json]
//
// It does three things:
//   1. every transaction in the evidence file is FINALIZED and executed as expected;
//   2. every check record in the contract's ledger is read back individually;
//   3. the SLA arithmetic (uptime, coverage, credit, service state) is recomputed
//      from that ledger and compared with what the contract publishes.
//
// It exits non-zero if anything disagrees.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NETWORKS, makeClient, retry, sleep, isRateLimited } from "./lib/client.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function parseArgs(argv) {
  const args = { network: "studionet", evidence: "evidence/live-runs.json" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--network") args.network = argv[++i];
    else if (argv[i] === "--evidence") args.evidence = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const network = NETWORKS[args.network];
if (!network) throw new Error(`unknown network ${args.network}`);

const deploymentPath = resolve(repoRoot, "deployments", `${args.network}.json`);
if (!existsSync(deploymentPath)) {
  console.error(`missing deployment record: ${deploymentPath}`);
  process.exit(2);
}
const deployment = JSON.parse(readFileSync(deploymentPath, "utf8"));
const address = deployment.address;
console.log(`network      : ${args.network} (chain ${deployment.chainId})`);
console.log(`contract     : ${address}`);
console.log(`explorer     : ${network.explorer}/address/${address}`);

// A keyless client: no account is attached, so nothing here can sign anything.
const { client } = await makeClient(args.network, undefined);
client.account = undefined;

const failures = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "  ok  " : " FAIL "} ${label}: ${JSON.stringify(actual)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
  if (!ok) failures.push(label);
  return ok;
}

// --------------------------------------------------------------------------- //
// A paced reader
// --------------------------------------------------------------------------- //
// The hosted RPC enforces a request budget of 30 requests per minute. This
// script makes a few hundred reads, so it paces itself at a little under the
// limit and waits out the server's own `retry_after_seconds` if it is
// refused anyway. Without this the verification dies halfway through with a
// rate-limit error, which would be a failure of the script rather than of
// the contract.
const RPC_MIN_INTERVAL_MS = 2100;
let nextRpcAt = 0;

async function rpc(operation, label = "read") {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const wait = nextRpcAt - Date.now();
    if (wait > 0) await sleep(wait);
    nextRpcAt = Date.now() + RPC_MIN_INTERVAL_MS;
    try {
      return await operation();
    } catch (error) {
      if (isRateLimited(error) && attempt < 7) {
        const requested = Number(error?.details?.retry_after_seconds ?? error?.cause?.data?.retry_after_seconds ?? 5);
        const pause = Math.max(Number.isFinite(requested) ? requested : 5, 5) * 1000;
        console.log(`  (rpc request budget reached; waiting ${pause / 1000}s)`);
        nextRpcAt = 0;
        await sleep(pause);
        continue;
      }
      if (attempt < 7) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw new Error(`${label} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`${label} failed`);
}

const readContract = (functionName, args = []) =>
  rpc(() => client.readContract({ address, functionName, args }), functionName);
const getTransaction = (hash) => rpc(() => client.getTransaction({ hash }), `tx ${hash}`);

// --------------------------------------------------------------------------- //
// 1. Transactions
// --------------------------------------------------------------------------- //
const evidencePath = resolve(repoRoot, args.evidence);
let evidence = null;
if (!existsSync(evidencePath)) {
  console.error(` FAIL  missing evidence file: ${evidencePath}`);
  failures.push("missing evidence file");
} else {
  try {
    evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  } catch (error) {
    console.error(` FAIL  the evidence file is not valid JSON: ${error.message}`);
    failures.push("unreadable evidence file");
  }
}

console.log("\n[1] recorded transactions");
if (!evidence) {
  console.error(" FAIL  there is no evidence to check");
} else if (!evidence.runs || evidence.runs.length === 0) {
  console.error(" FAIL  the evidence file records no transactions");
  failures.push("empty evidence file");
} else {
  // The expectations live here, not in the evidence file. A file that says
  // what it expects would only be checked against itself.
  //
  //   * every recorded transaction has to be FINALIZED;
  //   * every transaction outside a group has to have run the contract
  //     successfully;
  //   * the rate-limit group has to be three transactions for the same
  //     service from three different accounts, of which exactly one is
  //     accepted and the other two are refused.
  const groups = new Map();
  for (const run of evidence.runs) {
    let tx = null;
    try {
      tx = await getTransaction(run.tx);
    } catch (error) {
      failures.push(`tx ${run.tx} unreadable`);
      console.log(` FAIL  ${run.label}: could not read tx ${run.tx}`);
      continue;
    }
    const statusOk = tx.statusName === "FINALIZED";
    if (!statusOk) {
      failures.push(`tx ${run.tx} status ${tx.statusName} != FINALIZED`);
    }

    if (run.group) {
      const name = run.group;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ run, tx, statusOk });
      continue;
    }

    const execOk = tx.txExecutionResultName === "FINISHED_WITH_RETURN";
    if (!execOk) {
      failures.push(
        `tx ${run.tx} execution ${tx.txExecutionResultName} != FINISHED_WITH_RETURN`,
      );
    }
    console.log(
      `${statusOk && execOk ? "  ok  " : " FAIL "} ${run.label}: ${tx.statusName} / ${tx.txExecutionResultName} ${network.explorer}/tx/${run.tx}`,
    );
  }

  for (const [name, members] of groups) {
    const accepted = members.filter((m) => m.tx.txExecutionResultName === "FINISHED_WITH_RETURN");
    const refused = members.filter((m) => m.tx.txExecutionResultName === "FINISHED_WITH_ERROR");
    const statusesOk = members.every((m) => m.statusOk);
    const services = new Set(members.map((m) => String(m.run.args?.[0] ?? "")));
    const callers = new Set(members.map((m) => String(m.tx.from_address ?? "")));
    const problems = [];
    if (members.length !== 3) problems.push(`${members.length} members, expected 3`);
    if (services.size !== 1) problems.push(`${services.size} services, expected 1`);
    if (callers.size !== members.length) {
      problems.push(`${callers.size} distinct callers for ${members.length} members`);
    }
    if (accepted.length !== 1) problems.push(`${accepted.length} accepted, expected 1`);
    if (refused.length !== 2) problems.push(`${refused.length} refused, expected 2`);
    if (!statusesOk) problems.push("a member is not FINALIZED");
    const ok = problems.length === 0;
    if (!ok) failures.push(`group ${name}: ${problems.join(", ")}`);
    console.log(
      `${ok ? "  ok  " : " FAIL "} group ${name}: ${accepted.length} accepted, ${refused.length} refused, ${callers.size} distinct callers (exactly one may be accepted)`,
    );
    for (const member of members) {
      console.log(
        `        ${member.run.label}: ${member.tx.statusName} / ${member.tx.txExecutionResultName} from ${member.tx.from_address} ${network.explorer}/tx/${member.run.tx}`,
      );
    }
  }
}

// --------------------------------------------------------------------------- //
// 2. Ledger
// --------------------------------------------------------------------------- //
console.log("\n[2] contract state");
const serviceCount = Number(await readContract("get_service_count"));
const checkCount = Number(await readContract("get_check_count"));
const maxChecks = Number(await readContract("get_max_checks"));
console.log(`  services: ${serviceCount}   checks: ${checkCount}   ledger cap: ${maxChecks}`);
if (checkCount === 0) {
  console.error(" FAIL  the contract has no check records; nothing to re-derive");
  failures.push("empty ledger");
}

const ledger = [];
const limit = Math.min(checkCount, maxChecks);
for (let index = 1; index <= limit; index += 1) {
  const raw = await readContract("get_check", [index]);
  ledger.push(JSON.parse(raw));
}
if (checkCount > limit) {
  console.error(` FAIL  the ledger holds more records than the contract's own cap`);
  failures.push("ledger longer than its cap");
}
check("ledger length", ledger.length, limit);

// --------------------------------------------------------------------------- //
// 3. Independent re-derivation of every published number
// --------------------------------------------------------------------------- //
console.log("\n[3] re-derived SLA arithmetic");
const STATE_NAMES = ["UNKNOWN", "HEALTHY", "WARNING", "BREACHED"];

for (let serviceId = 1; serviceId <= serviceCount; serviceId += 1) {
  const published = JSON.parse(
    await readContract("get_service", [serviceId]),
  );
  const policy = published.policy;

  const records = ledger.filter((record) => Number(record.service_id) === serviceId);
  const up = records.filter((r) => r.status === "UP").length;
  const fault = records.filter((r) => r.status === "DOWN" && r.attribution === "PROVIDER_FAULT").length;
  const planned = records.filter((r) => r.status === "DOWN" && r.attribution === "PLANNED").length;
  const unverifiable = records.filter(
    (r) => r.status === "UNVERIFIABLE" || (r.status === "DOWN" && r.attribution === "UNVERIFIABLE"),
  ).length;
  const total = records.length;
  const billable = up + fault + planned;

  const uptime = billable === 0 ? 0 : Math.floor((up * 10000) / billable);
  const coverage = total === 0 ? 0 : Math.floor(((total - unverifiable) * 10000) / total);
  // The minimum number of checks counts conclusive checks only, exactly like
  // the contract does.
  const enough =
    billable > 0 && billable >= policy.min_checks && coverage >= policy.min_coverage_bps;
  let credit = 0;
  if (enough) {
    const shortfall = Math.max(0, policy.target_uptime_bps - uptime);
    credit = Math.min(policy.max_credit_bps, Math.floor((shortfall * policy.credit_bps_per_point) / 100));
  }
  // Wei amounts are exact integers. A JSON number cannot hold one above 2^53,
  // so the published strings are used when they are there.
  const fee = BigInt(policy.monthly_fee_wei_str ?? String(policy.monthly_fee_wei));
  const creditAmount = (fee * BigInt(credit)) / 10000n;

  // Replay the state machine.
  let state = 0;
  let streak = 0;
  let breaches = 0;
  for (const record of records) {
    if (record.status === "UP") {
      state = 1;
      streak = 0;
    } else if (record.status === "UNVERIFIABLE") {
      // state is left untouched
    } else if (record.attribution === "PROVIDER_FAULT") {
      streak += 1;
      if (streak >= policy.confirm_failures) {
        state = 3;
        breaches += 1;
      } else {
        state = 2;
      }
    } else if (record.attribution === "PLANNED") {
      streak = 0;
      state = 2;
    } else {
      state = 2;
    }
  }

  const label = `service ${serviceId} (${published.name})`;
  console.log(`  ${label}: ${STATE_NAMES[state]} / ${records.length} checks`);
  check(`${label} uptime_bps`, published.uptime_bps, uptime);
  check(`${label} coverage_bps`, published.coverage_bps, coverage);
  check(`${label} verdict`, published.verdict, enough ? "MEASURED" : "INSUFFICIENT_EVIDENCE");
  check(`${label} credit_bps`, published.credit_bps, credit);
  check(
    `${label} credit_amount_wei`,
    published.credit_amount_wei_str ?? String(published.credit_amount_wei),
    creditAmount.toString(),
  );
  check(`${label} health`, Number(published.state), state);
  check(`${label} fail_streak`, published.fail_streak, streak);
  check(`${label} breach_count`, published.breach_count, breaches);
  check(`${label} checks_total`, published.checks_total, total);
  check(`${label} checks_up`, published.checks_up, up);
  check(`${label} checks_fault`, published.checks_fault, fault);
  check(`${label} checks_planned`, published.checks_planned, planned);
  check(`${label} checks_unverifiable`, published.checks_unverifiable, unverifiable);

  // The protocol-native getters must agree with the JSON view.
  const health = Number(await readContract("get_health", [serviceId]));
  const verdict = await readContract("get_verdict", [serviceId]);
  const uptimeGetter = Number(
    await readContract("get_measured_uptime_bps", [serviceId]),
  );
  const coverageGetter = Number(
    await readContract("get_coverage_bps", [serviceId]),
  );
  const creditGetter = Number(
    await readContract("get_credit_bps", [serviceId]),
  );
  check(`${label} get_health`, health, state);
  check(`${label} get_verdict`, verdict, enough ? "MEASURED" : "INSUFFICIENT_EVIDENCE");
  check(`${label} get_measured_uptime_bps`, uptimeGetter, uptime);
  check(`${label} get_coverage_bps`, coverageGetter, coverage);
  check(`${label} get_credit_bps`, creditGetter, credit);
}

// --------------------------------------------------------------------------- //
// 4. The protocol's own rules, checked against the ledger
// --------------------------------------------------------------------------- //
console.log("\n[4] the expected protocol outcomes");
//
// The expectations live here, not in the evidence file. A file that says what
// it expects would only be checked against itself.
//
// The interesting claims are:
//   * a healthy dependency is UP, including one that answers 404 when 404 is
//     what it promised;
//   * a failure with a machine-readable status feed is the provider's fault,
//     it carries the provider's own words as its receipt, and the second
//     confirmed failure breaches the SLA and publishes a service credit;
//   * a failure with no feed, or with a feed that cannot be read, blames
//     nobody and carries no receipt;
//   * an unreachable endpoint is unverifiable, not a failure;
//   * an unattributed record never carries a quote, and a blamed record
//     always carries one.
// The reason codes that mean "there was no evidence about the present".
// The model supplies its own wording on the unstructured path, so the
// abstentions are listed by what they mean rather than by their exact
// spelling; the contract's own refusals are in the same set.
const NO_EVIDENCE_REASONS = [
  "HTTP_503|NO_COVERING_INCIDENT",
  "HTTP_503|NO_MATCHING_INCIDENT",
  "HTTP_503|NO_APPLICABLE_STATUS",
  "HTTP_503|NO_CURRENT_SERVICE_STATUS",
  "HTTP_503|STALE_EVIDENCE",
  "HTTP_503|EVIDENCE_NOT_CURRENT",
  "HTTP_503|EVIDENCE_NOT_LOCATED",
  "HTTP_503|ATTRIBUTION_NOT_CORROBORATED",
];

const EXPECTED_SERVICES = [
  {
    id: 1,
    name: "JSONPlaceholder Todo API",
    feed: "",
    records: [
      { status: "UP", attribution: "NONE" },
      { status: "UP", attribution: "NONE" },
      // The accepted member of the rate-limit group is a third check here.
      { status: "UP", attribution: "NONE" },
    ],
    state: 1,
    credit: 0,
    verdict: "MEASURED",
  },
  {
    id: 2,
    name: "Example Domain page",
    feed: "",
    records: [{ status: "UP", attribution: "NONE" }],
    state: 1,
    credit: 0,
    verdict: "MEASURED",
  },
  {
    id: 3,
    name: "GitHub API (missing repo, expected 404)",
    feed: "",
    records: [{ status: "UP", attribution: "NONE" }],
    state: 1,
    credit: 0,
    verdict: "MEASURED",
  },
  {
    id: 4,
    name: "Postman Echo (status API)",
    feed: "https://status.postman.com/api/v2/summary.json",
    records: [
      { status: "DOWN", attribution: "PROVIDER_FAULT", reasonStartsWith: "HTTP_503|", quote: "present" },
      { status: "DOWN", attribution: "PROVIDER_FAULT", reasonStartsWith: "HTTP_503|", quote: "present" },
    ],
    state: 3,
    credit: 3000,
    verdict: "MEASURED",
  },
  {
    id: 5,
    name: "Postman Echo (no incident feed)",
    feed: "",
    records: [
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonStartsWith: "HTTP_503|NO_STATUS_FEED",
        quote: "none",
      },
    ],
    state: 2,
    credit: 0,
    verdict: "INSUFFICIENT_EVIDENCE",
  },
  {
    id: 6,
    name: "Postman Echo (broken incident feed)",
    feed: "https://postman-echo.com/status/503",
    records: [
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonStartsWith: "HTTP_503|STATUS_FEED_",
        quote: "none",
      },
    ],
    state: 2,
    credit: 0,
    verdict: "INSUFFICIENT_EVIDENCE",
  },
  {
    id: 7,
    name: "Postman Echo (status page)",
    feed: "https://status.postman.com/",
    // An unstructured feed: the model reads the page, so the verdict is the
    // model's - but a verdict may only be published with a receipt, and the
    // receipt has to be about the present.
    records: [
      {
        status: "DOWN",
        attribution: "PROVIDER_FAULT",
        reasonStartsWith: "HTTP_503|",
        quote: "present",
      },
      {
        status: "DOWN",
        attribution: "PROVIDER_FAULT",
        reasonStartsWith: "HTTP_503|",
        quote: "present",
      },
    ],
    state: 3,
    credit: 3000,
    verdict: "MEASURED",
  },
  {
    id: 8,
    name: "Postman Echo (incident history)",
    feed: "https://status.postman.com/history.rss",
    // The archive. It is full of real sentences about real events, and none
    // of them is about the failure that is happening now. The model reads it
    // and abstains, so the contract records the failure without blame and
    // without a receipt. The reason code is the model's own wording, so it
    // is checked against the set of codes that mean "there was no evidence
    // about the present" - the model's abstentions, and the contract's own
    // refusals (a receipt that is about another day, or a quote the
    // validators could not corroborate).
    records: [
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonIn: NO_EVIDENCE_REASONS,
        quote: "none",
      },
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonIn: NO_EVIDENCE_REASONS,
        quote: "none",
      },
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonIn: NO_EVIDENCE_REASONS,
        quote: "none",
      },
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonIn: NO_EVIDENCE_REASONS,
        quote: "none",
      },
      {
        status: "DOWN",
        attribution: "UNVERIFIABLE",
        reasonIn: NO_EVIDENCE_REASONS,
        quote: "none",
      },
    ],
    state: 2,
    credit: 0,
    verdict: "INSUFFICIENT_EVIDENCE",
  },
  {
    id: 9,
    name: "Unresolvable host",
    feed: "",
    records: [
      {
        status: "UNVERIFIABLE",
        attribution: "NONE",
        reasonStartsWith: "FETCH_FAILED",
        quote: "none",
      },
    ],
    state: 0,
    credit: 0,
    verdict: "INSUFFICIENT_EVIDENCE",
  },
  {
    id: 10,
    name: "Postman Echo (feed that changes per request)",
    feed: "https://httpbin.org/uuid",
    records: [
      {
        status: "DOWN",
        attribution: ["PROVIDER_FAULT", "PLANNED", "UNVERIFIABLE"],
        reasonStartsWith: "HTTP_503|",
        quote: "iff-blamed",
      },
    ],
    state: 2,
    verdict: null,
  },
];

check("service count", serviceCount, EXPECTED_SERVICES.length);

for (const expected of EXPECTED_SERVICES) {
  const label = `service ${expected.id} (${expected.name})`;
  const published = JSON.parse(await readContract("get_service", [expected.id]));
  const records = ledger.filter((record) => Number(record.service_id) === expected.id);

  check(`${label} name`, published.name, expected.name);
  check(`${label} status_url`, published.status_url, expected.feed);
  check(`${label} record count`, records.length, expected.records.length);

  for (const [index, want] of expected.records.entries()) {
    const record = records[index];
    if (!record) {
      failures.push(`${label} record ${index + 1} is missing`);
      console.log(` FAIL  ${label} record ${index + 1}: missing`);
      continue;
    }
    const at = `${label} record ${index + 1}`;
    check(`${at} status`, record.status, want.status);
    const attributions = Array.isArray(want.attribution) ? want.attribution : [want.attribution];
    const attributionOk = attributions.includes(record.attribution);
    console.log(
      `${attributionOk ? "  ok  " : " FAIL "} ${at} attribution: ${record.attribution}${attributionOk ? "" : ` (expected one of ${attributions.join(", ")})`}`,
    );
    if (!attributionOk) failures.push(`${at} attribution`);
    if (want.reasonStartsWith && !String(record.reason).startsWith(want.reasonStartsWith)) {
      failures.push(`${at} reason ${record.reason}`);
      console.log(` FAIL  ${at} reason: ${record.reason} (expected it to start with ${want.reasonStartsWith})`);
    } else if (want.reasonIn) {
      if (!want.reasonIn.includes(record.reason)) {
        failures.push(`${at} reason ${record.reason}`);
        console.log(` FAIL  ${at} reason: ${record.reason} (expected one of ${want.reasonIn.join(", ")})`);
      } else {
        console.log(`  ok   ${at} reason: ${record.reason}`);
      }
    } else {
      console.log(`  ok   ${at} reason: ${record.reason}`);
    }
    // The receipt rule: a blamed record always carries the provider's words,
    // and an unattributed record never carries a quote at all.
    const blamed = record.attribution !== "UNVERIFIABLE" && record.attribution !== "NONE";
    const quotePresent = String(record.quote ?? "").trim() !== "";
    let quoteOk;
    if (want.quote === "present") quoteOk = quotePresent;
    else if (want.quote === "none") quoteOk = !quotePresent;
    else quoteOk = quotePresent === blamed;
    console.log(
      `${quoteOk ? "  ok  " : " FAIL "} ${at} quote: ${quotePresent ? "present" : "empty"}`,
    );
    if (!quoteOk) failures.push(`${at} quote`);
  }

  check(`${label} state`, Number(published.state), expected.state);
  if (expected.credit !== undefined) {
    check(`${label} credit_bps`, published.credit_bps, expected.credit);
  }
  if (expected.verdict !== null && expected.verdict !== undefined) {
    check(`${label} verdict`, published.verdict, expected.verdict);
  }
}

// The evidence file has to be about the contract that is deployed.
if (evidence) {
  check("evidence contract", evidence.contract, address);
  check("evidence deploy tx", evidence.deployTx, deployment.deployTx);
}

console.log("\n" + "-".repeat(60));
if (failures.length > 0) {
  console.error(`FAILED: ${failures.length} mismatch(es)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("ALL CHECKS PASSED: the published state matches an independent re-derivation.");
