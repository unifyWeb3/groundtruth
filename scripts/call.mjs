// Calls write methods on a deployed contract and prints the resulting state.
//   node scripts/call.mjs --address 0x.. --method run_check --args '["1"]' [--network studionet]
import {
  makeClient,
  fundStudioAccount,
  estimateFees,
  waitForFinalization,
  explorerTxUrl,
  retry,
} from "./lib/client.mjs";

function parseArgs(argv) {
  const args = { network: "studionet", address: "", method: "", args: "[]", views: "get_service" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--network") args.network = argv[++i];
    else if (key === "--address") args.address = argv[++i];
    else if (key === "--method") args.method = argv[++i];
    else if (key === "--args") args.args = argv[++i];
    else if (key === "--views") args.views = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.address || !args.method) {
  console.error("usage: node scripts/call.mjs --address 0x.. --method name --args '[...]'");
  process.exit(1);
}

const { client, account } = await makeClient(args.network);
await fundStudioAccount(client, account.address);

const callArgs = JSON.parse(args.args).map((value) =>
  typeof value === "number" && Number.isInteger(value) ? BigInt(value) : value,
);

const fees = await estimateFees(client);
const hash = await retry(
  () =>
    client.writeContract({
      account,
      address: args.address,
      functionName: args.method,
      args: callArgs,
      fees,
    }),
  { label: `submit ${args.method}` },
);
console.log(`tx=${hash}`);
console.log(`explorer=${explorerTxUrl(args.network, hash)}`);

const tx = await waitForFinalization(client, hash);
console.log(`status=${tx?.statusName} execution=${tx?.txExecutionResultName}`);

for (const view of args.views.split(",").map((v) => v.trim()).filter(Boolean)) {
  try {
    const value = await retry(
      () => client.readContract({ address: args.address, functionName: view, args: [] }),
      { label: `read ${view}` },
    );
    console.log(`${view}=${JSON.stringify(value)}`);
  } catch (error) {
    console.log(`${view}=ERR ${String(error.message).slice(0, 200)}`);
  }
}
