// Makes sure the console's dependencies are installed.
//
//   node scripts/ensure-web-deps.mjs
//
// The repository has two dependency trees: the root one (the GenLayer SDK
// and the tooling) and the console's one, in `web/`. A judge who clones
// the repository and runs `npm ci` gets the root tree; without this step
// `npm run verify` would stop with `tsc: not found`.
//
// This is a separate script rather than a `postinstall` hook on purpose:
// npm 11 refuses to run lifecycle scripts that are not explicitly allowed,
// so a `postinstall` would fail on a stock npm. Calling it from the
// scripts that need it works on every npm.
//
// It is idempotent and it does nothing when the console's dependencies are
// already there.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const webRoot = resolve(repoRoot, "web");

/**
 * Installs the console's dependencies if they are missing.
 *
 * Returns true when the console can be built and typechecked.
 */
export function ensureWebDependencies() {
  if (existsSync(resolve(webRoot, "node_modules", "vite", "package.json"))) {
    return true;
  }
  console.log("installing the console dependencies");
  const install = spawnSync("npm", ["ci"], { cwd: webRoot, stdio: "inherit" });
  if (install.status !== 0) {
    console.error("could not install the console dependencies");
    return false;
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!ensureWebDependencies()) process.exit(1);
}
