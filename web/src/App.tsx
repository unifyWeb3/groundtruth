// The console shell.
//
// One layout, five screens, and a hash router with no dependency. The
// contract address can be overridden from the query string, so a reader can
// open the console against any Groundtruth deployment without a rebuild.

import { useCallback, useEffect, useState } from "react";

import { NavLink } from "./components/Layout.tsx";
import {
  connectWallet,
  switchToStudioNetwork,
  walletAvailable,
  walletChainId,
} from "./lib/client.ts";
import {
  CHAIN_ID,
  EXPLORER_URL,
  RPC_URL,
  currentContractAddress,
  explorerAddressUrl,
  isAddress,
  rememberContractAddress,
  studioImportUrl,
} from "./lib/config.ts";
import { parseRoute, watchServiceId } from "./lib/router.ts";
import type { Route } from "./lib/router.ts";
import MethodView from "./routes/MethodView.tsx";
import NewServiceView from "./routes/NewServiceView.tsx";
import RegisterView from "./routes/RegisterView.tsx";
import SamplesView from "./routes/SamplesView.tsx";
import ServiceView from "./routes/ServiceView.tsx";

function currentRoute(): Route {
  return parseRoute(window.location.hash);
}

export default function App() {
  const [route, setRoute] = useState<Route>(currentRoute);
  const [account, setAccount] = useState<string | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletChain, setWalletChain] = useState<number | null>(null);
  const [contractInput, setContractInput] = useState(currentContractAddress());
  const [contractError, setContractError] = useState<string | null>(null);
  const watchId = watchServiceId();

  useEffect(() => {
    const onHashChange = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const refreshChain = useCallback(async () => {
    setWalletChain(await walletChainId());
  }, []);

  useEffect(() => {
    void refreshChain();
  }, [refreshChain, account]);

  const connect = useCallback(async () => {
    setWalletError(null);
    try {
      const address = await connectWallet();
      setAccount(address);
      await refreshChain();
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : String(error));
    }
  }, [refreshChain]);

  const switchNetwork = useCallback(async () => {
    setWalletError(null);
    try {
      await switchToStudioNetwork();
      await refreshChain();
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : String(error));
    }
  }, [refreshChain]);

  const applyContract = useCallback(() => {
    const value = contractInput.trim();
    if (!isAddress(value)) {
      setContractError("A contract address looks like 0x followed by 40 hex characters.");
      return;
    }
    rememberContractAddress(value);
    setContractError(null);
    const url = new URL(window.location.href);
    url.searchParams.set("contract", value);
    window.history.replaceState(null, "", url.toString());
    // A reload is the honest way to re-point every cached client at the new
    // contract: it guarantees no page state survives from the old address.
    window.location.reload();
  }, [contractInput]);

  const address = currentContractAddress();

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <span className="brand-name">Groundtruth</span>
          <span className="brand-tagline">
            Service truth with receipts, measured by GenLayer validators.
          </span>
        </div>

        <nav className="rail-nav" aria-label="Sections">
          <NavLink to="/" current={route.name === "register"}>
            Service register
          </NavLink>
          <NavLink to="/new-service" current={route.name === "new-service"}>
            Register a dependency
          </NavLink>
          <NavLink to="/method" current={route.name === "method"}>
            How a verdict is reached
          </NavLink>
          <NavLink to="/samples" current={route.name === "samples"}>
            Sample measurements
          </NavLink>
        </nav>

        <dl className="rail-meta">
          <div>
            <dt>Network</dt>
            <dd>Studionet · chain {CHAIN_ID}</dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd>
              {address ? (
                <a href={explorerAddressUrl(address)}>{address.slice(0, 10)}…</a>
              ) : (
                "not set"
              )}
            </dd>
          </div>
          <div>
            <dt>Wallet</dt>
            <dd>
              {account ? (
                <span title={account}>{account.slice(0, 10)}…</span>
              ) : walletAvailable() ? (
                <button type="button" className="button" onClick={connect}>
                  Connect
                </button>
              ) : (
                <span>no wallet detected</span>
              )}
            </dd>
          </div>
          {account && walletChain !== null && walletChain !== CHAIN_ID ? (
            <div>
              <dt>Wallet network</dt>
              <dd>
                <button type="button" className="button" onClick={switchNetwork}>
                  Switch to Studionet
                </button>
              </dd>
            </div>
          ) : null}
        </dl>
      </aside>

      <main className="main">
        {walletError ? (
          <div className="banner banner-error" role="alert">
            <p>
              <strong>The wallet did not connect.</strong> {walletError}
            </p>
          </div>
        ) : null}

        {route.name === "register" ? (
          <RegisterView watchId={watchId} />
        ) : route.name === "new-service" ? (
          <NewServiceView account={account} onConnect={connect} />
        ) : route.name === "service" ? (
          <ServiceView serviceId={route.id} />
        ) : route.name === "method" ? (
          <MethodView />
        ) : route.name === "samples" ? (
          <SamplesView contract={address} />
        ) : route.name === "not-found" ? (
          <>
            <div className="page-head">
              <div>
                <h1 className="page-title">Nothing here</h1>
                <p className="page-subtitle">
                  <span className="mono">#{route.path}</span> is not a screen of this console.
                </p>
              </div>
            </div>
            <a className="button button-primary" href="#/">
              Back to the service register
            </a>
          </>
        ) : (
          <RegisterView watchId={watchId} />
        )}

        <section className="section">
          <div className="card">
            <h2 className="section-title">Point this console at a contract</h2>
            <p className="page-subtitle">
              The console reads the contract over the public RPC at{" "}
              <span className="mono">{RPC_URL}</span> and needs no wallet to do so. Point it at a
              different deployment to inspect that one instead.
            </p>
            <div className="field" style={{ marginTop: "var(--space-3)" }}>
              <label htmlFor="contract-address">Contract address</label>
              <input
                id="contract-address"
                className="mono"
                value={contractInput}
                onChange={(event) => setContractInput(event.target.value)}
                placeholder="0x…"
              />
              {contractError ? <span className="field-error">{contractError}</span> : null}
            </div>
            <div className="button-row" style={{ marginTop: "var(--space-3)" }}>
              <button type="button" className="button" onClick={applyContract}>
                Use this contract
              </button>
              {address ? (
                <>
                  <a className="button" href={explorerAddressUrl(address)}>
                    Open on the explorer
                  </a>
                  <a className="button" href={studioImportUrl(address)}>
                    Import into Studio
                  </a>
                </>
              ) : null}
            </div>
            <p className="page-subtitle" style={{ marginTop: "var(--space-3)" }}>
              Explorer: <span className="mono">{EXPLORER_URL}</span>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
