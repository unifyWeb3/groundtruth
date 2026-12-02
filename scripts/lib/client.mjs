// Shared GenLayer client helpers for the Groundtruth tooling.
//
// Notes on this environment:
//  * The hosted GenLayer RPC answers 403 to requests without a browser-ish User-Agent,
//    so every fetch is patched with one.
//  * DNS in this sandbox is flaky and IPv6 routes are sometimes dead, so we pin the
//    DNS result order to IPv4 first and retry transport failures.
import { setDefaultResultOrder } from "node:dns";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, createAccount } from "genlayer-js";
import { chains } from "genlayer-js";

setDefaultResultOrder("ipv4first");

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");

/**
 * Loads the local .env file (if present) into process.env.
 * Values already present in the environment win, so CI can override them.
 */
export function loadEnv() {
  const envPath = resolve(repoRoot, ".env");
  if (!existsSync(envPath)) return {};
  const loaded = {};
  for (const rawLine of readFileSync(envPath, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    loaded[key] = value;
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return loaded;
}

loadEnv();

export const NETWORKS = {
  studionet: {
    key: "studionet",
    label: "GenLayer Studionet (stable Studio)",
    chain: chains.studionet,
    chainId: 61999,
    rpc: "https://studio.genlayer.com/api",
    explorer: "https://explorer-studio.genlayer.com",
    explorerAddressPath: "/address/",
    explorerTxPath: "/tx/",
    faucet: "sim_fundAccount",
  },
  "studio-dev": {
    key: "studio-dev",
    label: "GenLayer Studio Next (preview)",
    chain: chains.studioDevnet,
    chainId: 61997,
    rpc: "https://studio-dev.genlayer.com/api",
    explorer: "https://explorer-studio-next.genlayer.com",
    explorerAddressPath: "/address/",
    explorerTxPath: "/tx/",
    faucet: "sim_fundAccount",
  },
};

export function patchFetch() {
  if (globalThis.__groundtruthFetchPatched) return;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const headers = new Headers(init.headers || {});
    if (!headers.has("User-Agent")) {
      headers.set("User-Agent", "Mozilla/5.0 (compatible; groundtruth/1.0)");
    }
    let lastError;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        return await original(input, { ...init, headers });
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
      }
    }
    throw lastError;
  };
  globalThis.__groundtruthFetchPatched = true;
}

patchFetch();

export async function makeClient(networkKey = "studionet", account = null) {
  const network = NETWORKS[networkKey];
  if (!network) throw new Error(`unknown network ${networkKey}`);
  const resolvedAccount = account || deployerAccount();
  const client = createClient({ chain: network.chain, account: resolvedAccount });
  return { client, account: resolvedAccount, network };
}

/**
 * The throwaway deployer account.
 *
 * Prefers GROUNDTRUTH_DEPLOYER_PRIVATE_KEY from the environment (or .env) so
 * that deployments and demo transactions come from one stable address; falls
 * back to a freshly generated account. The key is never printed.
 */
export function deployerAccount() {
  const privateKey = process.env.GROUNDTRUTH_DEPLOYER_PRIVATE_KEY;
  if (privateKey && privateKey.trim() !== "") {
    return createAccount(privateKey.trim());
  }
  return createAccount();
}

/** Credits a fresh address on a Studio network with simulated GEN. */
export async function fundStudioAccount(client, address, amountWei = "100000000000000000000") {
  await retry(() => client.request({ method: "sim_fundAccount", params: [address, amountWei] }));
}

/** Sleeps for a number of milliseconds. */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Extracts the server's requested back-off from an RPC error, if it gave one.
 *
 * The hosted RPC enforces a request budget per minute and answers with
 * `retry_after_seconds`. Waiting exactly that long is much better than
 * guessing: guessing shorter means being refused again.
 */
export function retryAfterSeconds(error) {
  const candidates = [
    error?.details?.retry_after_seconds,
    error?.cause?.data?.retry_after_seconds,
    error?.data?.retry_after_seconds,
  ];
  for (const value of candidates) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

/** True when the error is the RPC's request-budget refusal rather than a fault. */
export function isRateLimited(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /rate limit/i.test(message);
}

/**
 * Runs an operation again when the transport fails.
 *
 * The hosted RPC sits behind a CDN that occasionally refuses connections for
 * a few seconds, and it enforces a request budget per minute. A demo run is
 * twenty minutes long, so one dropped request should not cost the whole run:
 * the operation is repeated, and only a failure that survives every attempt
 * is reported.
 */
export async function retry(operation, { attempts = 6, delayMs = 3000, label = "rpc" } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      // A contract-level error is a real answer, not a transport failure.
      if (/UserError|revert|execution error/i.test(message)) throw error;
      let wait = delayMs * (attempt + 1);
      if (isRateLimited(error)) {
        const requested = retryAfterSeconds(error);
        wait = Math.max(requested * 1000, 5000);
      }
      console.warn(`  (${label} failed, attempt ${attempt + 1}/${attempts}: ${message.split("\n")[0]})`);
      if (attempt < attempts - 1) {
        await sleep(wait);
      }
    }
  }
  throw lastError;
}

/** Fee preset for Studionet (fee policy is enabled on Studio). */
export async function estimateFees(client) {
  return retry(async () => {
    const estimate = await client.estimateTransactionFees({
      leaderTimeunitsAllocation: 100n,
      validatorTimeunitsAllocation: 200n,
      rotations: [0n],
    });
    return { distribution: estimate.distribution, feeValue: estimate.feeValue };
  }, { label: "estimate fees" });
}

/** Polls until the transaction reaches FINALIZED. Returns the transaction object. */
export async function waitForFinalization(client, hash, { timeoutMs = 15 * 60 * 1000, intervalMs = 4000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await client.getTransaction({ hash });
      if (last.statusName === "FINALIZED") return last;
    } catch {
      // transport hiccup: keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return last;
}

export function explorerAddressUrl(networkKey, address) {
  const network = NETWORKS[networkKey];
  return `${network.explorer}${network.explorerAddressPath}${address}`;
}

export function explorerTxUrl(networkKey, hash) {
  const network = NETWORKS[networkKey];
  return `${network.explorer}${network.explorerTxPath}${hash}`;
}
