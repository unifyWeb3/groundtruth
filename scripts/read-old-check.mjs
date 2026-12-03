// Reads one check record from any deployed Groundtruth contract.
//
//   node scripts/read-old-check.mjs --address 0x.. --check 10 [--network studionet]
//
// It exists because the live evidence file only holds the current contract,
// and the development record refers to an earlier deployment. The record is
// read back from the chain, not from a file.
import { NETWORKS, makeClient } from "./lib/client.mjs";

function parseArgs(argv) {
  const args = { network: "studionet", address: "", check: 1 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--network") args.network = argv[++i];
    else if (key === "--address") args.address = argv[++i];
    else if (key === "--check") args.check = Number(argv[++i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!NETWORKS[args.network]) throw new Error(`unknown network ${args.network}`);
if (!args.address) {
  console.error("--address is required");
  process.exit(2);
}

const { client } = await makeClient(args.network, undefined);
client.account = undefined;

const raw = await client.readContract({
  address: args.address,
  functionName: "get_check",
  args: [args.check],
});
const record = JSON.parse(raw);
console.log(raw);

const service = await client.readContract({
  address: args.address,
  functionName: "get_service",
  args: [record.service_id],
});
console.log(service);
