// The browser's link to the GenLayer network.
//
// Reads are keyless: a public JSON-RPC client with no account can call the
// contract's view methods. Writes need a wallet, and the wallet is asked for
// by address rather than by key: the SDK routes `eth_sendTransaction` to
// `window.ethereum` when the client is configured with an address string, so
// the transaction is signed by the wallet and the private key never exists in
// the page.

import { createClient, chains } from "genlayer-js";
import { CHAIN_ID, RPC_URL, currentContractAddress } from "./config.ts";
import type { Check, Service, ServiceSummary } from "./types.ts";

type AnyClient = ReturnType<typeof createClient>;

let readClient: AnyClient | null = null;
let writeClient: AnyClient | null = null;
let writeAddress: string | null = null;

function chainConfig() {
  const chain = chains.studionet;
  return { ...chain, rpcUrls: { ...chain.rpcUrls, default: { http: [RPC_URL] } } };
}

export function getReadClient(): AnyClient {
  if (!readClient) {
    readClient = createClient({ chain: chainConfig() });
  }
  return readClient;
}

export function getWriteClient(address: string): AnyClient {
  if (!writeClient || writeAddress !== address) {
    // An address (not a key) makes the SDK use the browser wallet.
    writeClient = createClient({ chain: chainConfig(), account: address as `0x${string}` });
    writeAddress = address;
  }
  return writeClient;
}

export class ContractReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractReadError";
  }
}

async function readJson<T>(method: string, args: unknown[]): Promise<T> {
  const client = getReadClient();
  const address = currentContractAddress();
  const raw = await client.readContract({
    address: address as `0x${string}`,
    functionName: method,
    args: args as never,
  });
  if (typeof raw !== "string") return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ContractReadError(`the contract returned something that is not JSON: ${raw}`);
  }
}

export async function fetchServiceCount(): Promise<number> {
  const client = getReadClient();
  const raw = await client.readContract({
    address: currentContractAddress() as `0x${string}`,
    functionName: "get_service_count",
    args: [],
  });
  return Number(raw);
}

export async function fetchCheckCount(): Promise<number> {
  const client = getReadClient();
  const raw = await client.readContract({
    address: currentContractAddress() as `0x${string}`,
    functionName: "get_check_count",
    args: [],
  });
  return Number(raw);
}

export async function fetchServices(): Promise<ServiceSummary[]> {
  return readJson<ServiceSummary[]>("get_services", []);
}

export async function fetchService(id: number): Promise<Service> {
  return readJson<Service>("get_service", [id]);
}

/**
 * The ledger of one service, newest first.
 *
 * The limit has to cover the service's whole history: the console re-derives
 * the published figures from these records, and a truncated history would make
 * the derivation disagree with the contract for the wrong reason.
 */
export async function fetchChecks(serviceId: number, limit = 1000): Promise<Check[]> {
  return readJson<Check[]>("get_checks", [serviceId, limit]);
}

export async function fetchCheck(id: number): Promise<Check | null> {
  const raw = await getReadClient().readContract({
    address: currentContractAddress() as `0x${string}`,
    functionName: "get_check",
    args: [id],
  });
  if (typeof raw !== "string" || raw === "{}" || raw === "") return null;
  try {
    return JSON.parse(raw) as Check;
  } catch {
    return null;
  }
}

// --------------------------------------------------------------------------- //
// Wallet
// --------------------------------------------------------------------------- //

export interface EthereumProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, handler: (...args: unknown[]) => void): void;
}

export function getProvider(): EthereumProvider | null {
  if (typeof window === "undefined") return null;
  const provider = (window as unknown as { ethereum?: EthereumProvider }).ethereum;
  return provider ?? null;
}

export function walletAvailable(): boolean {
  return getProvider() !== null;
}

export async function connectWallet(): Promise<string> {
  const provider = getProvider();
  if (!provider) {
    throw new Error(
      "No browser wallet found. Install a wallet that supports Ethereum RPC (for example MetaMask) and reload this page.",
    );
  }
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error("The wallet did not return an account.");
  }
  return accounts[0];
}

export async function walletChainId(): Promise<number | null> {
  const provider = getProvider();
  if (!provider) return null;
  try {
    const raw = (await provider.request({ method: "eth_chainId" })) as string;
    return Number.parseInt(raw, 16);
  } catch {
    return null;
  }
}

export async function walletBalance(address: string): Promise<bigint | null> {
  const provider = getProvider();
  if (!provider) return null;
  try {
    const raw = (await provider.request({
      method: "eth_getBalance",
      params: [address, "latest"],
    })) as string;
    return BigInt(raw);
  } catch {
    return null;
  }
}

/**
 * Adds the GenLayer Studio network to the wallet, or asks the wallet to switch
 * to it. Studio chains are not known to most wallets out of the box.
 */
export async function switchToStudioNetwork(): Promise<string> {
  const provider = getProvider();
  if (!provider) throw new Error("No browser wallet found.");
  const chainIdHex = `0x${CHAIN_ID.toString(16)}`;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
    return "switched";
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 4902) {
      throw error instanceof Error ? error : new Error(String(error));
    }
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: "GenLayer Studio",
          nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 },
          rpcUrls: [RPC_URL],
        },
      ],
    });
    return "added";
  }
}

// --------------------------------------------------------------------------- //
// Writes
// --------------------------------------------------------------------------- //

export type WritePhase =
  | "idle"
  | "awaiting-signature"
  | "submitted"
  | "pending"
  | "accepted"
  | "finalized"
  | "failed";

export interface WriteOutcome {
  hash: string | null;
  phase: WritePhase;
  status: string | null;
  execution: string | null;
  message: string | null;
}

const TERMINAL_STATUSES = new Set([
  "FINALIZED",
  "CANCELED",
  "UNDETERMINED",
  "LEADER_TIMEOUT",
  "VALIDATORS_TIMEOUT",
]);

/**
 * Sends a write through the wallet and follows it to a final state.
 *
 * The phases are the chain's own, not the app's: a GenLayer transaction goes
 * from submitted through proposing and revealing to accepted, and only then
 * becomes final. The execution result is reported separately, because a
 * transaction can be final and still have failed its contract call.
 */
export async function submitWrite(
  address: string,
  method: string,
  args: unknown[],
  onPhase?: (outcome: WriteOutcome) => void,
): Promise<WriteOutcome> {
  const client = getWriteClient(address);
  let outcome: WriteOutcome = {
    hash: null,
    phase: "awaiting-signature",
    status: null,
    execution: null,
    message: null,
  };
  const emit = (next: Partial<WriteOutcome>) => {
    outcome = { ...outcome, ...next };
    onPhase?.(outcome);
  };

  try {
    const hash = await client.writeContract({
      address: currentContractAddress() as `0x${string}`,
      functionName: method,
      args: args as never,
    });
    emit({ hash, phase: "submitted", status: "SUBMITTED" });

    const deadline = Date.now() + 20 * 60 * 1000;
    while (Date.now() < deadline) {
      let tx: Record<string, unknown> | null = null;
      try {
        tx = (await client.getTransaction({ hash })) as unknown as Record<string, unknown>;
      } catch {
        // transport hiccup: keep polling
      }
      if (tx) {
        const status = String(tx.statusName ?? "");
        const execution = (tx.txExecutionResultName as string | undefined) ?? null;
        if (status === "ACCEPTED") emit({ phase: "accepted", status, execution });
        if (status === "FINALIZED") {
          emit({ phase: "finalized", status, execution });
          if (execution && execution !== "FINISHED_WITH_RETURN") {
            emit({
              phase: "failed",
              message:
                execution === "NONDET_DISAGREE"
                  ? "The validators did not agree on the result, so no record was written. The check has to be run again."
                  : execution === "UNDETERMINED"
                    ? "The transaction ended undetermined and no record was written."
                    : `The transaction finished with ${execution}.`,
            });
          }
          return outcome;
        }
        if (TERMINAL_STATUSES.has(status)) {
          emit({ phase: "failed", status, execution, message: `The transaction ended as ${status}.` });
          return outcome;
        }
        if (status && status !== "ACCEPTED") emit({ phase: "pending", status, execution });
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    emit({ phase: "failed", message: "The transaction did not reach a final state in time." });
    return outcome;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The wallet did not send the transaction.";
    emit({ phase: "failed", message });
    return outcome;
  }
}
