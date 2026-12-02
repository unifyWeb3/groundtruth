// Lints the Intelligent Contract with the GenLayer Studio linter (sim_lintContract).
//   node scripts/lint.mjs [--contract contracts/groundtruth.py]
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NETWORKS, makeClient } from "./lib/client.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function parseArgs(argv) {
  const args = { network: "studionet", contract: "contracts/groundtruth.py" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--network") args.network = argv[++i];
    else if (argv[i] === "--contract") args.contract = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!NETWORKS[args.network]) throw new Error(`unknown network ${args.network}`);

const code = readFileSync(resolve(repoRoot, args.contract), "utf8");
const { client } = await makeClient(args.network);

const result = await client.request({ method: "sim_lintContract", params: [code] });
const results = result?.results || [];
const summary = result?.summary || {};
console.log(`lint summary: ${JSON.stringify(summary)}`);
for (const finding of results) {
  console.log(
    `- [${finding.severity || "info"}] ${finding.message || JSON.stringify(finding)}`,
    finding.location ? JSON.stringify(finding.location) : "",
  );
}
const errors = results.filter((finding) => (finding.severity || "").toLowerCase() === "error");
if (errors.length > 0) {
  console.error(`lint failed: ${errors.length} error(s)`);
  process.exit(1);
}
console.log("lint ok");
