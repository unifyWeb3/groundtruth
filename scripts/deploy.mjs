// Deploys a Groundtruth Intelligent Contract and records the deployment.
//
//   node scripts/deploy.mjs --contract contracts/groundtruth.py --network studionet
//
// Writes deployments/<network>.json (tracked evidence) and prints the address.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  NETWORKS,
  makeClient,
  fundStudioAccount,
  estimateFees,
  waitForFinalization,
  explorerAddressUrl,
  retry,
} from "./lib/client.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function parseArgs(argv) {
  const args = { network: "studionet", contract: "contracts/groundtruth.py", ctor: "[]", note: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--network") args.network = argv[++i];
    else if (key === "--contract") args.contract = argv[++i];
    else if (key === "--ctor") args.ctor = argv[++i];
    else if (key === "--note") args.note = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const network = NETWORKS[args.network];
if (!network) throw new Error(`unknown network ${args.network}`);

const code = readFileSync(resolve(repoRoot, args.contract), "utf8");
const ctorArgs = JSON.parse(args.ctor);

const { client, account } = await makeClient(args.network);
await fundStudioAccount(client, account.address);

const fees = await estimateFees(client);
const txHash = await retry(() => client.deployContract({ code, args: ctorArgs, fees }), {
  label: "deploy",
});
console.log(`deploy_tx=${txHash}`);
console.log(`deployer=${account.address}`);

const tx = await waitForFinalization(client, txHash);
console.log(`status=${tx?.statusName} execution=${tx?.txExecutionResultName}`);
if (!tx || tx.txExecutionResultName !== "FINISHED_WITH_RETURN") {
  console.error("deployment did not finish with a return value; refusing to record an address");
  process.exit(2);
}

const address = tx.to_address;
console.log(`address=${address}`);
console.log(`explorer=${explorerAddressUrl(args.network, address)}`);

const outDir = resolve(repoRoot, "deployments");
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, `${args.network}.json`);
writeFileSync(
  outFile,
  `${JSON.stringify(
    {
      network: args.network,
      networkLabel: network.label,
      chainId: network.chainId,
      rpc: network.rpc,
      explorer: network.explorer,
      contract: args.contract,
      constructorArgs: ctorArgs,
      address,
      deployTx: txHash,
      deployer: account.address,
      deployedAt: new Date().toISOString(),
      note: args.note,
    },
    null,
    2,
  )}\n`,
);
console.log(`recorded=${outFile}`);
