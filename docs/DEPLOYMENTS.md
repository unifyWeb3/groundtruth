# Deployments

## The deployed contract

| | |
| --- | --- |
| Network | **GenLayer Studionet** (the stable Studio network) |
| Chain ID | 61999 |
| RPC | `https://studio.genlayer.com/api` |
| Explorer | <https://explorer-studio.genlayer.com> |
| Contract | [`0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982`](https://explorer-studio.genlayer.com/address/0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982) |
| Deploy transaction | [`0x49ede442432787ec2d2ea33cd8176c8eda06c1497748e16542283dda59b53476`](https://explorer-studio.genlayer.com/tx/0x49ede442432787ec2d2ea33cd8176c8eda06c1497748e16542283dda59b53476) |
| Constructor | `max_checks_total = 1000` |
| Deployed by | `0x81826E58Df90D1da81a7E07437208563509b71af` (a throwaway key, gitignored) |

The machine-readable record is in [`deployments/studionet.json`](../deployments/studionet.json),
and the transaction that produced each measurement is in
[`docs/TX_HASHES.md`](TX_HASHES.md).

## The fallback network

| | |
| --- | --- |
| Network | **Studio Next** (the preview Studio network) |
| Chain ID | 61997 |
| RPC | `https://studio-dev.genlayer.com/api` |
| Explorer | <https://explorer-studio-next.genlayer.com> |

Both networks were reachable and healthy when they were chosen. Studionet is
the deployment target because it is the stable network that the explorer and
the Portal index. Studio Next is the fallback: the same scripts deploy to it
with `--network studio-dev`.

Bradbury (chain 4221, `https://scan.bradbury.genlayer.com`) was also checked
and is healthy, but its explorer does not use the `/address/0x…` deployment
URL pattern the Portal accepts, so it is not the target.

## How the deployment was made

```bash
node scripts/deploy.mjs --contract contracts/groundtruth.py \
  --network studionet --ctor '[1000]' --note "Groundtruth v1.0 final"
```

The script compiles the contract against the **live GenVM runner** before
deploying, through `scripts/lib/check_runner.py`. This is not ceremony: the
runner requires a blank line after the dependency header, and a contract that
gets that wrong is rejected with `invalid_contract runner malformed` and an
empty stderr. The compile step makes that failure impossible to miss.

The deployer key is generated once into a gitignored `.env`:

```
GROUNDTRUTH_DEPLOYER_PRIVATE_KEY=...
```

It is never printed, never logged and never committed. The account is funded
through the network's `sim_fundAccount`, which credits any address with
simulated GEN: no real funds, no faucet account, no user approval.

## The console

| | |
| --- | --- |
| Host | Vercel (static build, no server) |
| URL | see the repository README and `docs/DEPLOYMENTS.md` in the published repository |

The console is a static single-page app. It reads the contract over the
public RPC from the browser, so there is no backend to deploy, no API key in
the bundle and no server to keep running.

The contract address can be overridden at runtime from the query string
(`?contract=0x…`) or from local storage, so the same deployed build can be
pointed at any Groundtruth contract.

## Verifying a deployment

```bash
npm run check:live
```

This reads the contract over the public RPC without a wallet and re-derives
every published number from the raw ledger. If the contract's figures and the
re-derived figures disagree, it exits non-zero and says which service
disagrees. It is the same check the console offers a reader, in a script.
