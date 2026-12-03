// Measures the timings the cost document quotes, and enriches the evidence
// file with the chain facts a judge would want to check for themselves.
//
//   node scripts/measure-timing.mjs [--network studionet]
//
// Two things are measured, both from the chain:
//
//   1. For every transaction in evidence/live-runs.json: the sender, the
//      submission timestamp and the timestamp of the consensus decision
//      (`created_timestamp` to `timestamp_awaiting_finalization`). The
//      sender matters for the rate-limit proof: three different accounts,
//      one accepted and two refused. The decision time is the part of the
//      lifecycle that does the work - the web fetch and the model call
//      happen inside it.
//
//   2. The wall clock from submission to FINALIZED. It is measured on a
//      transaction that reverts on purpose - `run_check` for a service that
//      does not exist - so that the ledger is not touched and no third
//      party's API is called. The revert skips the fetch and the model, so
//      it is the floor for the lifecycle; the finality window is the floor
//      minus the revert's own decision time.
//
// The enriched fields are written back into evidence/live-runs.json and the
// summary into evidence/timings.json. Nothing is invented: every number is
// read from the chain, and the evidence file is only added to.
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
  isRateLimited,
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

// The hosted RPC enforces a request budget of 30 requests per minute.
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
        const requested = Number(
          error?.details?.retry_after_seconds ?? error?.cause?.data?.retry_after_seconds ?? 5,
        );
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

const { client, account } = await makeClient(args.network);
await fundStudioAccount(client, account.address);

const evidencePath = resolve(repoRoot, "evidence", "live-runs.json");
const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
if (evidence.contract.toLowerCase() !== address.toLowerCase()) {
  console.error("the evidence file is about another contract; refusing to mix them");
  process.exit(2);
}

// --------------------------------------------------------------------------- //
// 1. Enrich every recorded transaction with what the chain says about it
// --------------------------------------------------------------------------- //
console.log(`\n[1] reading ${evidence.runs.length} recorded transactions from the chain`);

const decisions = [];
for (const run of evidence.runs) {
  const tx = await rpc(() => client.getTransaction({ hash: run.tx }), `tx ${run.tx}`);
  const submitted = Number(tx.created_timestamp ?? 0);
  const decided = Number(tx.timestamp_awaiting_finalization ?? 0);
  const decisionSeconds = submitted && decided ? decided - submitted : null;
  run.from = String(tx.from_address ?? "");
  run.submitted_at = submitted;
  run.decided_at = decided;
  run.decision_seconds = decisionSeconds;
  if (decisionSeconds !== null) decisions.push(decisionSeconds);
  console.log(
    `  ${run.tx.slice(0, 12)}… from ${run.from.slice(0, 10)}… submitted ${submitted} decided ${decided} (+${decisionSeconds}s) ${run.txExecutionResultName ?? tx.txExecutionResultName}`,
  );
}

// The rate-limit group is the claim that is easiest to doubt and easiest to
// check, so it is checked here rather than asserted: three transactions for
// one service, three different accounts, submitted at the same second, of
// which exactly one was accepted.
const groups = new Map();
for (const run of evidence.runs) {
  if (!run.group) continue;
  if (!groups.has(run.group)) groups.set(run.group, []);
  groups.get(run.group).push(run);
}
const groupReport = [];
for (const [name, members] of groups) {
  const callers = new Set(members.map((m) => m.from));
  const submitted = new Set(members.map((m) => m.submitted_at));
  const accepted = members.filter((m) => m.execution === "FINISHED_WITH_RETURN").length;
  const refused = members.filter((m) => m.execution === "FINISHED_WITH_ERROR").length;
  const report = {
    group: name,
    members: members.length,
    distinctCallers: callers.size,
    distinctSubmissionSeconds: submitted.size,
    accepted,
    refused,
    callers: [...callers],
    submissionSeconds: [...submitted],
    transactions: members.map((m) => m.tx),
  };
  groupReport.push(report);
  console.log(
    `\n  group ${name}: ${report.members} transactions, ${report.distinctCallers} distinct callers, ${report.distinctSubmissionSeconds} distinct submission second(s), ${report.accepted} accepted, ${report.refused} refused`,
  );
}

// --------------------------------------------------------------------------- //
// 2. The end-to-end wall clock, measured on a transaction that reverts
// --------------------------------------------------------------------------- //
console.log("\n[2] timing a full transaction lifecycle (a deliberate revert)");

const countBefore = Number(
  await rpc(() => client.readContract({ address, functionName: "get_check_count", args: [] }), "count"),
);
const fees = await estimateFees(client);
const started = Date.now();
const revertHash = await retry(
  () =>
    client.writeContract({
      account,
      address,
      functionName: "run_check",
      // A service that does not exist: the contract reverts before it fetches
      // anything, so the ledger stays exactly as it was.
      args: [999999n],
      fees,
    }),
  { label: "submit the timing transaction" },
);
const submittedAt = Date.now();
console.log(`  submitted ${revertHash} (${(submittedAt - started) / 1000}s to submit)`);
const reverted = await waitForFinalization(client, revertHash, { timeoutMs: 8 * 60 * 1000 });
const finalizedAt = Date.now();
const endToEndSeconds = (finalizedAt - submittedAt) / 1000;
console.log(
  `  -> ${reverted?.statusName} / ${reverted?.txExecutionResultName} after ${endToEndSeconds.toFixed(1)}s`,
);
const countAfter = Number(
  await rpc(() => client.readContract({ address, functionName: "get_check_count", args: [] }), "count"),
);
console.log(`  ledger records before ${countBefore}, after ${countAfter}`);
if (countAfter !== countBefore) {
  console.error(" FAIL  the timing transaction changed the ledger");
  process.exit(1);
}

const revertTx = await rpc(
  () => client.getTransaction({ hash: revertHash }),
  `tx ${revertHash}`,
);
const revertDecision = Number(revertTx.timestamp_awaiting_finalization ?? 0) - Number(revertTx.created_timestamp ?? 0);
const finalityWindow = endToEndSeconds - revertDecision;
console.log(`  decision ${revertDecision}s, finality window ${finalityWindow.toFixed(1)}s`);

// --------------------------------------------------------------------------- //
// 3. Write it down
// --------------------------------------------------------------------------- //
const sorted = [...decisions].sort((a, b) => a - b);
const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
const summary = {
  measuredAt: new Date().toISOString(),
  network: args.network,
  chainId: deployment.chainId,
  contract: address,
  method:
    "Decision times are the chain's own timestamps: created_timestamp to timestamp_awaiting_finalization. " +
    "The end-to-end wall clock was measured on a transaction that reverts on purpose (run_check for a " +
    "service that does not exist), which skips the fetch and the model, so it is the floor for the " +
    "lifecycle; the finality window is that floor minus the revert's own decision time.",
  decisionSeconds: {
    transactions: decisions.length,
    min: sorted[0] ?? null,
    max: sorted[sorted.length - 1] ?? null,
    median,
    values: sorted,
  },
  finalityWindowSeconds: Number(finalityWindow.toFixed(1)),
  endToEndFloorSeconds: Number(endToEndSeconds.toFixed(1)),
  endToEndFloorTransaction: revertHash,
  endToEndFloorExplorer: explorerTxUrl(args.network, revertHash),
  endToEndFloorResult: `${reverted?.statusName} / ${reverted?.txExecutionResultName}`,
  ledgerRecordsBefore: countBefore,
  ledgerRecordsAfter: countAfter,
  groups: groupReport,
};

evidence.timings = {
  decision_seconds: {
    min: sorted[0] ?? null,
    max: sorted[sorted.length - 1] ?? null,
    median,
  },
  groups: groupReport,
};
writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);

const timingsPath = resolve(repoRoot, "evidence", "timings.json");
writeFileSync(timingsPath, `${JSON.stringify(summary, null, 2)}\n`);

console.log(`\nevidence updated: ${evidencePath}`);
console.log(`timings written:  ${timingsPath}`);
console.log(
  `\ndecision time over ${decisions.length} recorded transactions: min ${sorted[0]}s, median ${median}s, max ${sorted[sorted.length - 1]}s`,
);
console.log(`finality window ${finalityWindow.toFixed(1)}s; a check therefore takes about ${(median + finalityWindow).toFixed(0)}-${(sorted[sorted.length - 1] + finalityWindow).toFixed(0)}s end to end`);
