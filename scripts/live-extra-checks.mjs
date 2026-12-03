// Runs additional live checks against a service that is already registered on
// the deployed contract, and folds them into the recorded evidence.
//
//   node scripts/live-extra-checks.mjs --service 8 --count 3 [--network studionet]
//
// The live demo runs one check per situation. Some situations are worth more
// than one look, because the model is not deterministic: it reads the same
// feed and sometimes reaches a conclusion and sometimes abstains. The
// incident archive is the case that matters - a provider's archive is full of
// real sentences about real events, and a model can quote one of them and
// call it the explanation for a failure that is happening now.
//
// The contract refuses that, but the refusal is only reachable when the model
// actually quotes the old entry. Running the same check several times
// records both outcomes: the model abstaining, and the contract refusing the
// receipt it cannot accept.
//
// Every transaction is recorded in the evidence file and re-checked against
// the chain by scripts/check-live.mjs.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  NETWORKS,
  makeClient,
  fundStudioAccount,
  estimateFees,
  waitForFinalization,
  explorerTxUrl,
  retry,
  sleep,
} from "./lib/client.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function parseArgs(argv) {
  const args = { network: "studionet", service: 0, count: 1, gap: 35000 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--network") args.network = argv[++i];
    else if (key === "--service") args.service = Number(argv[++i]);
    else if (key === "--count") args.count = Number(argv[++i]);
    else if (key === "--gap") args.gap = Number(argv[++i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const network = NETWORKS[args.network];
if (!network) throw new Error(`unknown network ${args.network}`);
if (!Number.isInteger(args.service) || args.service < 1) {
  console.error("--service must be a positive integer");
  process.exit(2);
}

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

const evidencePath = resolve(repoRoot, "evidence", "live-runs.json");
if (!existsSync(evidencePath)) {
  console.error(`missing evidence file: ${evidencePath}`);
  process.exit(2);
}
const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
if (evidence.contract.toLowerCase() !== address.toLowerCase()) {
  console.error("the evidence file is about another contract; refusing to mix them");
  process.exit(2);
}

const service = JSON.parse(
  await retry(
    () => client.readContract({ address, functionName: "get_service", args: [args.service] }),
    { label: "read the service" },
  ),
);
console.log(`service  : ${args.service} - ${service.name}`);
console.log(`feed     : ${service.status_url || "(none)"}`);

const fees = await estimateFees(client);
const added = [];

for (let index = 1; index <= args.count; index += 1) {
  const label = `extra check #${index} on service ${args.service} (${service.name})`;
  const hash = await retry(
    () =>
      client.writeContract({
        account,
        address,
        functionName: "run_check",
        args: [BigInt(args.service)],
        fees,
      }),
    { label: `submit ${label}` },
  );
  console.log(`  ${label}: submitted ${hash}`);
  const tx = await waitForFinalization(client, hash, { timeoutMs: 8 * 60 * 1000 });
  console.log(`    -> ${tx?.statusName} / ${tx?.txExecutionResultName}  ${explorerTxUrl(args.network, hash)}`);
  added.push({
    label,
    tx: hash,
    method: "run_check",
    args: [String(args.service)],
    status: tx?.statusName ?? "UNKNOWN",
    execution: tx?.txExecutionResultName ?? "UNKNOWN",
    expectStatus: "FINALIZED",
    expectExecution: "FINISHED_WITH_RETURN",
    explorer: explorerTxUrl(args.network, hash),
  });
  if (index < args.count) await sleep(args.gap);
}

// --------------------------------------------------------------------------- //
// Fold the new transactions into the evidence and re-read the whole ledger.
// --------------------------------------------------------------------------- //
const checkCount = Number(
  await client.readContract({ address, functionName: "get_check_count", args: [] }),
);
const checks = [];
for (let index = 1; index <= checkCount; index += 1) {
  const raw = await client.readContract({ address, functionName: "get_check", args: [index] });
  checks.push(JSON.parse(raw));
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

evidence.runs = [...evidence.runs, ...added];
evidence.checks = checks;
evidence.services = services;
evidence.recordedAt = new Date().toISOString();
writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);

console.log(`\nevidence updated: ${evidencePath}`);
console.log(`runs: ${evidence.runs.length}   checks: ${checks.length}   services: ${services.length}`);
console.log("\nthe records this service now holds:");
for (const record of checks.filter((record) => Number(record.service_id) === args.service)) {
  console.log(
    `  #${record.id} ${record.status} ${record.attribution} ${record.reason} quote=${JSON.stringify(record.quote)}`,
  );
}
