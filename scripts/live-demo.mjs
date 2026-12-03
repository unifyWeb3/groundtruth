// Runs the real Groundtruth flows against the deployed contract on a public
// network and records the transaction hashes as evidence.
//
//   node scripts/live-demo.mjs [--network studionet]
//
// Nothing here is mocked: the validators fetch the real public endpoints below
// and the model really adjudicates the failures. The services are chosen so
// that every contract path is exercised for real, and each failing endpoint is
// paired with a feed published by the provider that actually operates it:
//
//   1. JSONPlaceholder  -> a healthy JSON API (exercises the JSON content assertion)
//   2. example.com      -> a healthy page (exercises the marker content assertion)
//   3. the GitHub API for a repository that does not exist, registered with
//      expected_status 404 (exercises the expected-status assertion: the
//      dependency answers exactly as promised, so it is UP)
//   4. Postman Echo /status/503 with Postman's machine-readable status feed,
//      twice: the provider publishes that nothing is wrong, so the failure is
//      the provider's fault, the binding quote is the provider's own status
//      line, and the second confirmed failure breaches the SLA and publishes
//      a service credit
//   5. Postman Echo /status/503 with no incident feed at all: there is no
//      evidence, so nobody is blamed and the failure counts against coverage
//   6. Postman Echo /status/503 with a feed that answers with an error: a
//      broken feed is not evidence either, so nobody is blamed
//   7. Postman Echo /status/503 with Postman's rendered status page: no
//      machine-readable status, so the model reads the page and its quote is
//      what binds the verdict to the page
//   8. Postman Echo /status/503 with Postman's incident history feed, which
//      says nothing about the present: the evidence the model finds there is
//      about another day, so the failure is recorded without blame
//   9. an .invalid host (exercises the UNVERIFIABLE path: the fetch cannot resolve)
//  10. Postman Echo /status/503 with a feed that answers differently on every
//      request: the validators cannot corroborate a quote that was copied out
//      of a page that has already changed, so the failure is recorded without
//      blame
//  11. three checks for one service inside the rate-limit window, sent by three
//      accounts at the same time: only the first one may be accepted
//
// The failing endpoint is Postman Echo, which is Postman's own public service,
// and the feed paired with it is Postman's own status page. The pairing
// matters: a status feed that belongs to a different provider is not evidence
// about this endpoint, and a model that notices that is right to withhold its
// agreement.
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
    min_checks: 1,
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

// The registry, in the order the services are registered. The order matters:
// the service id is part of the evidence, and the checkers read these names.
//
// The failing endpoint is Postman Echo, which is Postman's own public service
// and answers 503 on request. The feed that is paired with it is Postman's own
// status page. The pairing matters: a status feed that belongs to a different
// provider is not evidence about this endpoint, and a model that notices that
// is right to withhold its agreement.
const SERVICES = [
  {
    name: "JSONPlaceholder Todo API",
    url: "https://jsonplaceholder.typicode.com/todos/1",
    feed: "",
    policy: policy({ json_path: "userId", json_equals: "1", min_checks: 2 }),
    label: "register: JSONPlaceholder Todo API (healthy, JSON content assertion)",
  },
  {
    name: "Example Domain page",
    url: "https://example.com",
    feed: "",
    policy: policy({ marker: "Example Domain" }),
    label: "register: Example Domain page (healthy, marker content assertion)",
  },
  {
    name: "GitHub API (missing repo, expected 404)",
    url: "https://api.github.com/repos/genlayerlabs/groundtruth-demo-missing-repo-9f3a2c",
    feed: "",
    policy: policy({ expected_status: 404 }),
    label: "register: GitHub API missing repo (answers as promised, expected status 404)",
  },
  {
    name: "Postman Echo (status API)",
    url: "https://postman-echo.com/status/503",
    feed: "https://status.postman.com/api/v2/summary.json",
    policy: policy({ min_checks: 2, confirm_failures: 2 }),
    label: "register: Postman Echo 503 (failing, machine-readable status feed)",
  },
  {
    name: "Postman Echo (no incident feed)",
    url: "https://postman-echo.com/status/503",
    feed: "",
    policy: policy(),
    label: "register: Postman Echo 503 (failing, no incident feed)",
  },
  {
    name: "Postman Echo (broken incident feed)",
    url: "https://postman-echo.com/status/503",
    feed: "https://postman-echo.com/status/503",
    policy: policy(),
    label: "register: Postman Echo 503 (failing, the incident feed answers with an error)",
  },
  {
    name: "Postman Echo (status page)",
    url: "https://postman-echo.com/status/503",
    feed: "https://status.postman.com/",
    policy: policy({ min_checks: 2, confirm_failures: 2 }),
    label: "register: Postman Echo 503 (failing, status page only a reader can judge)",
  },
  {
    name: "Postman Echo (incident history)",
    url: "https://postman-echo.com/status/503",
    feed: "https://status.postman.com/history.rss",
    policy: policy(),
    label: "register: Postman Echo 503 (failing, incident history that says nothing about now)",
  },
  {
    name: "Unresolvable host",
    url: "https://groundtruth-demo.invalid/health",
    feed: "",
    policy: policy(),
    label: "register: Unresolvable host (unverifiable)",
  },
  {
    name: "Postman Echo (feed that changes per request)",
    url: "https://postman-echo.com/status/503",
    feed: "https://httpbin.org/uuid",
    policy: policy(),
    label: "register: Postman Echo 503 (failing, a feed that is different on every request)",
  },
];

for (const service of SERVICES) {
  await write("register_service", [service.name, service.url, service.feed, service.policy], service.label);
}

// --------------------------------------------------------------------------- //
// 2. Measurements
// --------------------------------------------------------------------------- //
console.log("\n[2] run checks (real endpoints, real validators)");

const check = async (serviceId, label) => write("run_check", [BigInt(serviceId)], label);

await check(1, "check #1: JSONPlaceholder (expect UP)");
await sleep(32000);
await check(1, "check #2: JSONPlaceholder (expect UP)");

await check(2, "check #3: example.com marker (expect UP)");

await check(3, "check #4: GitHub API missing repo (expect UP, 404 as promised)");

await check(4, "check #5: Postman Echo 503 with Postman's status API (expect DOWN / provider fault, warning)");
await sleep(32000);
await check(4, "check #6: Postman Echo 503 with Postman's status API (expect DOWN / provider fault, breach)");

await check(5, "check #7: Postman Echo 503 with no incident feed (expect no blame)");
await check(6, "check #8: Postman Echo 503 with a broken incident feed (expect no blame)");
await check(7, "check #9: Postman Echo 503 with Postman's status page (expect the model's quote)");
await sleep(32000);
await check(7, "check #10: Postman Echo 503 with Postman's status page (expect a breach)");
await check(8, "check #11: Postman Echo 503 with Postman's incident history (expect no blame)");
await check(9, "check #12: unresolvable host (expect UNVERIFIABLE)");
await check(10, "check #13: Postman Echo 503 with a feed that changes per request (expect no blame)");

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
