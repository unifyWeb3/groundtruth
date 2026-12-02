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
  const install = spawnSync("npm", ["ci"], {
    cwd: webRoot,
    stdio: "inherit",
    env: childEnvironment(),
  });
  if (install.status !== 0) {
    console.error("could not install the console dependencies");
    return false;
  }
  return true;
}

/**
 * The environment for a nested npm process.
 *
 * `npm run` exports its whole resolved configuration to the script it runs,
 * so a nested npm inherits `npm_config_allow_scripts` from whatever `.npmrc`
 * the machine has. npm 11 treats that environment variable as the
 * `--allow-scripts` command-line option, and refuses to accept that option
 * for a project-scoped install:
 *
 *     npm error code EALLOWSCRIPTS
 *     npm error --allow-scripts is not allowed in project-scoped installs.
 *
 * The nested install does not need the option - it inherits the same
 * `.npmrc` files from disk - so the variable is dropped here.
 */
function childEnvironment() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^npm_config_allow[-_]?scripts$/i.test(key)) delete env[key];
  }
  return env;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!ensureWebDependencies()) process.exit(1);
}
