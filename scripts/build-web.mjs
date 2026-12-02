// Builds the console against the committed deployment record.
//
//   node scripts/build-web.mjs [--network studionet]
//
// The console reads the contract over the public RPC from the browser, so it
// needs to know three things at build time: the RPC, the chain id, and the
// contract address. They are taken from `deployments/<network>.json`, which
// is committed to the repository. That means the build is reproducible from
// the commit alone: the console a deployment serves is pointed at the
// contract that same commit records, with nothing to remember and no secret
// to set.
//
// An explicit `VITE_GENLAYER_*` environment variable always wins, so a
// deployment can still be pointed somewhere else without a code change.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const webRoot = resolve(repoRoot, "web");

function parseArgs(argv) {
  const args = { network: process.env.GROUNDTRUTH_NETWORK || "studionet" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--network") args.network = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const deploymentPath = resolve(repoRoot, "deployments", `${args.network}.json`);
if (!existsSync(deploymentPath)) {
  console.error(`missing deployment record: ${deploymentPath}`);
  console.error("deploy first: npm run deploy -- --network " + args.network);
  process.exit(2);
}

const deployment = JSON.parse(readFileSync(deploymentPath, "utf8"));

const env = {
  ...process.env,
  VITE_GENLAYER_RPC_URL: process.env.VITE_GENLAYER_RPC_URL || deployment.rpc,
  VITE_GENLAYER_CHAIN_ID: process.env.VITE_GENLAYER_CHAIN_ID || String(deployment.chainId),
  VITE_GENLAYER_EXPLORER_URL: process.env.VITE_GENLAYER_EXPLORER_URL || deployment.explorer,
  VITE_GENLAYER_CONTRACT_ADDRESS:
    process.env.VITE_GENLAYER_CONTRACT_ADDRESS || deployment.address,
};

console.log(`building the console for ${args.network}`);
console.log(`  rpc      : ${env.VITE_GENLAYER_RPC_URL}`);
console.log(`  chain id : ${env.VITE_GENLAYER_CHAIN_ID}`);
console.log(`  contract : ${env.VITE_GENLAYER_CONTRACT_ADDRESS}`);

// The console has its own dependency tree. On a clean machine (a CI runner,
// a Vercel build) it has to be installed first.
if (!existsSync(resolve(webRoot, "node_modules", "vite"))) {
  console.log("installing the console dependencies");
  const install = spawnSync("npm", ["ci"], { cwd: webRoot, stdio: "inherit" });
  if (install.status !== 0) {
    console.error("could not install the console dependencies");
    process.exit(install.status ?? 1);
  }
}

const build = spawnSync("npm", ["run", "build"], { cwd: webRoot, stdio: "inherit", env });
if (build.status !== 0) {
  console.error("the console build failed");
  process.exit(build.status ?? 1);
}

console.log(`console built into ${resolve(webRoot, "dist")}`);
