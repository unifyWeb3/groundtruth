// Runtime configuration for the console.
//
// Everything is read from Vite environment variables so that a deployment can
// point at a different GenLayer network or contract without a code change.
// A contract address may also be overridden at runtime from the query string
// (`?contract=0x...`) or from local storage, which makes it possible to open
// the console against a freshly redeployed contract without rebuilding.

const CONTRACT_STORAGE_KEY = "groundtruth.contractAddress";

function envString(value: string | undefined, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed === "" ? fallback : trimmed;
}

function envNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const RPC_URL = envString(
  import.meta.env.VITE_GENLAYER_RPC_URL as string | undefined,
  "https://studio.genlayer.com/api",
);

export const CHAIN_ID = envNumber(
  import.meta.env.VITE_GENLAYER_CHAIN_ID as string | undefined,
  61999,
);

export const EXPLORER_URL = envString(
  import.meta.env.VITE_GENLAYER_EXPLORER_URL as string | undefined,
  "https://explorer-studio.genlayer.com",
).replace(/\/+$/, "");

const DEFAULT_CONTRACT = envString(
  import.meta.env.VITE_GENLAYER_CONTRACT_ADDRESS as string | undefined,
  "",
);

export function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

/** The contract the console is currently pointed at, if any. */
export function currentContractAddress(): string {
  if (typeof window === "undefined") return DEFAULT_CONTRACT;
  const fromQuery = new URLSearchParams(window.location.search).get("contract");
  if (fromQuery && isAddress(fromQuery)) return fromQuery;
  try {
    const stored = window.localStorage.getItem(CONTRACT_STORAGE_KEY);
    if (stored && isAddress(stored)) return stored;
  } catch {
    // local storage can be blocked; the query string still works
  }
  return DEFAULT_CONTRACT;
}

export function rememberContractAddress(address: string): void {
  try {
    window.localStorage.setItem(CONTRACT_STORAGE_KEY, address);
  } catch {
    // ignore
  }
}

export function explorerAddressUrl(address: string): string {
  return `${EXPLORER_URL}/address/${address}`;
}

export function explorerTxUrl(hash: string): string {
  return `${EXPLORER_URL}/tx/${hash}`;
}

export function studioImportUrl(address: string): string {
  return `https://studio.genlayer.com/?import-contract=${address}`;
}
