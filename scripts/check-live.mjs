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
let evidence = { runs: [] };
if (existsSync(evidencePath)) {
  evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
}

console.log("\n[1] recorded transactions");
if (!evidence.runs || evidence.runs.length === 0) {
  console.log("  (no evidence file yet - skipping)");
} else {
  // Runs that belong to a group are checked as a group: the rate limit is a
  // property of the group (exactly one check may be accepted in the window),
  // not of any single transaction.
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
    const expectedStatus = run.expectStatus || "FINALIZED";
    const statusOk = tx.statusName === expectedStatus;
    if (!statusOk) failures.push(`tx ${run.tx} status ${tx.statusName} != ${expectedStatus}`);

    if (run.group || /group/i.test(run.expectExecution || "")) {
      const name = run.group || "group";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ run, tx, statusOk });
      continue;
    }

    const execOk = !run.expectExecution || tx.txExecutionResultName === run.expectExecution;
    if (!execOk) failures.push(`tx ${run.tx} execution ${tx.txExecutionResultName} != ${run.expectExecution}`);
    console.log(
      `${statusOk && execOk ? "  ok  " : " FAIL "} ${run.label}: ${tx.statusName} / ${tx.txExecutionResultName} ${network.explorer}/tx/${run.tx}`,
    );
  }

  for (const [name, members] of groups) {
    const accepted = members.filter((m) => m.tx.txExecutionResultName === "FINISHED_WITH_RETURN");
    const refused = members.filter((m) => m.tx.txExecutionResultName === "FINISHED_WITH_ERROR");
    const statusesOk = members.every((m) => m.statusOk);
    const ok = statusesOk && accepted.length === 1 && refused.length === members.length - 1;
    if (!ok) {
      failures.push(
        `group ${name}: ${accepted.length} accepted and ${refused.length} refused out of ${members.length}`,
      );
    }
    console.log(
      `${ok ? "  ok  " : " FAIL "} group ${name}: ${accepted.length} accepted, ${refused.length} refused (exactly one may be accepted)`,
    );
    for (const member of members) {
      console.log(
        `        ${member.run.label}: ${member.tx.statusName} / ${member.tx.txExecutionResultName} ${network.explorer}/tx/${member.run.tx}`,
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
console.log(`  services: ${serviceCount}   checks: ${checkCount}`);
if (checkCount === 0) {
  console.error(" FAIL  the contract has no check records; nothing to re-derive");
  failures.push("empty ledger");
}

const ledger = [];
const limit = Math.min(checkCount, 500);
for (let index = 1; index <= limit; index += 1) {
  const raw = await readContract("get_check", [index]);
  ledger.push(JSON.parse(raw));
}
if (checkCount > limit) {
  console.log(`  note: only the first ${limit} of ${checkCount} records were read`);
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
  const enough =
    total >= policy.min_checks && coverage >= policy.min_coverage_bps;
  let credit = 0;
  if (enough) {
    const shortfall = Math.max(0, policy.target_uptime_bps - uptime);
    credit = Math.min(policy.max_credit_bps, Math.floor((shortfall * policy.credit_bps_per_point) / 100));
  }
  const creditAmount = Math.floor((policy.monthly_fee_wei * credit) / 10000);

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
  check(`${label} credit_amount_wei`, published.credit_amount_wei, creditAmount);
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

console.log("\n" + "-".repeat(60));
if (failures.length > 0) {
  console.error(`FAILED: ${failures.length} mismatch(es)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("ALL CHECKS PASSED: the published state matches an independent re-derivation.");
