// Runs the real Groundtruth flows against the deployed contract on a public
// network and records the transaction hashes as evidence.
//
//   node scripts/live-demo.mjs [--network studionet]
//
// Nothing here is mocked: the validators fetch the real public endpoints below
// and the model really adjudicates the failures. The services are chosen so
// that each contract path is exercised for real, and each failing endpoint is
// paired with a feed published by the provider that actually operates it:
//
//   1. JSONPlaceholder  -> a healthy JSON API (exercises the JSON content assertion)
//   2. example.com      -> a healthy page (exercises the marker content assertion)
//   3. the GitHub API for a repository that does not exist, registered with
//      expected_status 404 (exercises the expected-status assertion: the
//      dependency answers exactly as promised, so it is UP)
//   4. httpbin /status/503 with no incident feed (exercises the provider-fault
//      path and the warning -> breach state machine)
//   5. httpbin /status/503 with Postman's machine-readable status feed (the
//      provider publishes that nothing is wrong, so the failure is a provider
//      fault and the binding quote is the provider's own status line)
//   6. httpbin /status/503 with Postman's rendered status page: no
//      machine-readable status, so the model reads the page and its quote is
//      what binds the verdict to the page
//   7. httpbin /status/503 with Postman's incident history feed, which says
//      nothing about the present: there is no citable conclusion, so the
//      failure is recorded without blame
//   8. an .invalid host (exercises the UNVERIFIABLE path: the fetch cannot resolve)
//   9. two checks for one service inside the rate-limit window, sent by two
//      accounts at the same time: the second one has to be refused
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createAccount } from "genlayer-js";
import {
  NETWORKS,
  makeClient,
  fundStudioAccount,
  estimateFees,
  waitForFinalization,
  explorerTxUrl,
  retry,
} from "./lib/client.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function parseArgs(argv) {
  const args = { network: "studionet" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--network") args.network = argv[++i];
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
console.log(`network  : ${args.network} (chain ${deployment.chainId})`);
console.log(`contract : ${address}`);

const { client, account } = await makeClient(args.network);
await fundStudioAccount(client, account.address);
console.log(`caller   : ${account.address}\n`);

const runs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function write(method, callArgs, label, expectExecution = "FINISHED_WITH_RETURN") {
  const fees = await estimateFees(client);
  const hash = await retry(
    () =>
      client.writeContract({
        account,
        address,
        functionName: method,
        args: callArgs,
        fees,
      }),
    { label: `submit ${method}` },
  );
  process.stdout.write(`  ${label}: submitted ${hash}\n`);
  const tx = await waitForFinalization(client, hash);
  const execution = tx?.txExecutionResultName;
  const status = tx?.statusName;
  runs.push({
    label,
    tx: hash,
    method,
    args: callArgs.map((value) => (typeof value === "bigint" ? value.toString() : value)),
    status,
    execution,
    expectStatus: "FINALIZED",
    expectExecution,
    explorer: explorerTxUrl(args.network, hash),
  });
  console.log(`    -> ${status} / ${execution}  ${explorerTxUrl(args.network, hash)}`);
  return { hash, status, execution };
}

function policy(overrides = {}) {
  return JSON.stringify({
    target_uptime_bps: 9990,
    credit_bps_per_point: 1000,
    max_credit_bps: 3000,
    monthly_fee_wei: 1000000,
    min_checks: 2,
    min_coverage_bps: 8000,
    confirm_failures: 2,
    min_interval_seconds: 30,
    expected_status: 200,
    marker: "",
    json_path: "",
    json_equals: "",
    ...overrides,
  });
}

/** Reads the check record the contract just appended, for the evidence file. */
async function readCheck(index) {
  const raw = await client.readContract({ address, functionName: "get_check", args: [index] });
  return JSON.parse(raw);
}

// --------------------------------------------------------------------------- //
// 1. Register the services
// --------------------------------------------------------------------------- //
console.log("[1] register services");

await write(
  "register_service",
  [
    "JSONPlaceholder Todo API",
    "https://jsonplaceholder.typicode.com/todos/1",
    "",
    policy({ json_path: "userId", json_equals: "1" }),
  ],
  "register: JSONPlaceholder Todo API (healthy, JSON content assertion)",
);

await write(
  "register_service",
  [
    "Example Domain page",
    "https://example.com",
    "",
    policy({ marker: "Example Domain", min_checks: 1 }),
  ],
  "register: Example Domain page (healthy, marker content assertion)",
);

await write(
  "register_service",
  [
    "GitHub API (missing repo, expected 404)",
    "https://api.github.com/repos/genlayerlabs/groundtruth-demo-missing-repo-9f3a2c",
    "",
    policy({ expected_status: 404, min_checks: 1 }),
  ],
  "register: GitHub API missing repo (answers as promised, expected status 404)",
);

await write(
  "register_service",
  [
    "HTTPBin 503 probe (no incident feed)",
    "https://httpbin.org/status/503",
    "",
    policy({ min_checks: 2, confirm_failures: 2 }),
  ],
  "register: HTTPBin 503 probe (failing, no incident feed)",
);

await write(
  "register_service",
  [
    "HTTPBin 503 probe (Postman status API)",
    "https://httpbin.org/status/503",
    "https://status.postman.com/api/v2/summary.json",
    policy({ min_checks: 1 }),
  ],
  "register: HTTPBin 503 probe (failing, machine-readable status feed)",
);

await write(
  "register_service",
  [
    "HTTPBin 503 probe (Postman status page)",
    "https://httpbin.org/status/503",
    "https://status.postman.com/",
    policy({ min_checks: 1 }),
  ],
  "register: HTTPBin 503 probe (failing, status page only a reader can judge)",
);

await write(
  "register_service",
  [
    "HTTPBin 503 probe (Postman incident history)",
    "https://httpbin.org/status/503",
    "https://status.postman.com/history.rss",
    policy({ min_checks: 1 }),
  ],
  "register: HTTPBin 503 probe (failing, incident history that says nothing about now)",
);

await write(
  "register_service",
  [
    "Unresolvable host",
    "https://groundtruth-demo.invalid/health",
    "",
    policy({ min_checks: 1 }),
  ],
  "register: Unresolvable host (unverifiable)",
);

// --------------------------------------------------------------------------- //
// 2. Measurements
// --------------------------------------------------------------------------- //
console.log("\n[2] run checks (real endpoints, real validators)");

await write("run_check", [1n], "check #1: JSONPlaceholder (expect UP)");
await sleep(32000);
await write("run_check", [1n], "check #2: JSONPlaceholder (expect UP)");

await write("run_check", [2n], "check #3: example.com marker (expect UP)");

await write("run_check", [3n], "check #4: GitHub API missing repo (expect UP, 404 as promised)");

await write("run_check", [4n], "check #5: HTTPBin 503 (expect DOWN / provider fault, warning)");
await sleep(32000);
await write("run_check", [4n], "check #6: HTTPBin 503 (expect DOWN / provider fault, breach)");

await write(
  "run_check",
  [5n],
  "check #7: HTTPBin 503 with Postman's status API (expect quote-bound verdict)",
);

await write(
  "run_check",
  [6n],
  "check #8: HTTPBin 503 with Postman's status page (expect the model's quote)",
);

await write(
  "run_check",
  [7n],
  "check #9: HTTPBin 503 with Postman's incident history (expect no blame)",
);

await write("run_check", [8n], "check #10: unresolvable host (expect UNVERIFIABLE)");

// --------------------------------------------------------------------------- //
// 3. The rate limit has to refuse the checks in the same window
// --------------------------------------------------------------------------- //
// Three accounts, three transactions, sent at the same moment: they land
// inside the 30 second window the policy asks for, so all but the first have
// to be refused by the contract. The rate limit is per service, not per
// caller, so a second caller does not get around it.
//
// Three rather than two, because the transactions have to land close enough
// together to share a window: if they spread over two rounds the second one
// may fall outside the window, and the demo would prove nothing.
console.log("\n[3] the rate limit (three checks in one window, three accounts)");

const pairFees = await estimateFees(client);
const pairMethod = "run_check";
const pairArgs = [1n];

const callers = [account];
for (let index = 1; index < 3; index += 1) {
  // A fresh throwaway account per caller. The key never leaves this process
  // and is never written down.
  const fresh = await makeClient(args.network, createAccount());
  await fundStudioAccount(client, fresh.account.address);
  callers.push(fresh.account);
  console.log(`  caller ${index + 1}: ${fresh.account.address}`);
}

const hashes = await Promise.all(
  callers.map((caller) =>
    retry(
      () =>
        client.writeContract({
          account: caller,
          address,
          functionName: pairMethod,
          args: pairArgs,
          fees: pairFees,
        }),
      { label: "submit rate-limit group" },
    ),
  ),
);
for (const hash of hashes) console.log(`  submitted ${hash}`);

const pairResults = await Promise.all(
  hashes.map((hash) => waitForFinalization(client, hash, { timeoutMs: 8 * 60 * 1000 })),
);

for (const [index, tx] of pairResults.entries()) {
  const hash = hashes[index];
  const label = `rate-limit group #${index + 1}`;
  runs.push({
    label,
    tx: hash,
    method: pairMethod,
    args: ["1"],
    status: tx?.statusName ?? "UNKNOWN",
    execution: tx?.txExecutionResultName ?? "UNKNOWN",
    expectStatus: "FINALIZED",
    // The group is checked as a group: exactly one may be accepted and the
    // rest must be refused. See scripts/check-live.mjs.
    group: "rate-limit",
    expectExecution: "only one of the group may be accepted",
    explorer: explorerTxUrl(args.network, hash),
  });
  console.log(`  ${label}: ${tx?.statusName} / ${tx?.txExecutionResultName}`);
}

// --------------------------------------------------------------------------- //
// 4. Record the evidence
// --------------------------------------------------------------------------- //
const checkCount = Number(
  await client.readContract({ address, functionName: "get_check_count", args: [] }),
);
const records = [];
for (let index = 1; index <= checkCount; index += 1) {
  records.push(await readCheck(index));
}

const serviceCount = Number(
  await client.readContract({ address, functionName: "get_service_count", args: [] }),
);
const services = [];
for (let index = 1; index <= serviceCount; index += 1) {
  services.push(
    JSON.parse(await client.readContract({ address, functionName: "get_service", args: [index] })),
  );
}

const evidenceDir = resolve(repoRoot, "evidence");
mkdirSync(evidenceDir, { recursive: true });
const evidencePath = resolve(evidenceDir, "live-runs.json");
writeFileSync(
  evidencePath,
  `${JSON.stringify(
    {
      network: args.network,
      chainId: deployment.chainId,
      contract: address,
      deployTx: deployment.deployTx,
      explorer: network.explorer,
      rpc: network.rpc,
      recordedAt: new Date().toISOString(),
      runs,
      checks: records,
      services,
    },
    null,
    2,
  )}\n`,
);
console.log(`\nevidence written to ${evidencePath}`);
console.log(`runs: ${runs.length}   checks: ${records.length}   services: ${services.length}`);
