# Deployments

## The deployed contract

| | |
| --- | --- |
| Network | **GenLayer Studionet** (the stable Studio network) |
| Chain ID | 61999 |
| RPC | `https://studio.genlayer.com/api` |
| Explorer | <https://explorer-studio.genlayer.com> |
| Contract | [`0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488`](https://explorer-studio.genlayer.com/address/0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488) |
| Deploy transaction | [`0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e`](https://explorer-studio.genlayer.com/tx/0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e) |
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
| Production URL | <https://groundtruth-oxunify.vercel.app> |
| Project | `groundtruth` in the `oxunify` team, linked to `unifyWeb3/groundtruth` on GitHub |
| Built from | the commit the `v1.0` tag points at, on `master` |
| Deployment | see the history below; the tagged build's id is in the tag annotation |

### Production deployment history

Vercel gives every push a new deployment id, so the id of the live one
rotates. The id of the deployment built from the tagged commit is recorded in
the `v1.0` tag's annotation, because a commit cannot contain the id of the
deployment it is about to produce.

| Deployment | Built from | State |
| --- | --- | --- |
| `dpl_76SkhqEovHoK7Tm5vQhZAGJtZHGT` | `1b1f950` - the first push | `READY` |
| `dpl_6zaQ7DkCEqFPWFFH88oVuJ1JnTeP` | `5ebde97` - the submission text and the benchmark correction | `READY` |
| `dpl_6WQU8vaihxiYX1hKVrt5HFhgzei1` | `5ebde97` - the same commit, built again | `READY` |
| `dpl_4sZQkty4wyt214SwmYYwPU2xowhQ` | `0124663` - the model is shown the deciding fields | `READY` |
| `dpl_Hz9AgTWAU1GEPN7X39ZHUubQhkKL` | `1815257` - no evidence, no blame | `READY` |
| `dpl_FQwKLg5ypGc4Fkp9VPdTUUR92bbo` | `b15d437` - the final live run against the final contract | `READY` |
| `dpl_2CtHcEpybtamKi94vhXE6gngJPcb` | `b15d437` - the same commit, deployed again with the production alias | `READY` |
| `dpl_5ZecRoYUX6Tgxh9TR52CuXyqFLRF` | `03e0c12` - the documentation and console corrections | `READY` |
| `dpl_6qnFe2rgbm9JeJdpQdv3pKjCCaRo` | `1b1c3fb` - the deployment record | `READY` |

The live deployment is the newest production deployment for the project; the
one built from the tagged commit is named in the tag's annotation.

Each deployment's build log shows the commit it cloned (branch `master`),
`npm ci`, `npm run build`, and the contract address the bundle was built for
(`0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488`). The JavaScript and CSS it
serves have the same SHA-256 as the ones built and tested locally, so the
deployed bytes are the tested bytes.

The console is a static single-page app. It reads the contract over the
public RPC from the browser, so there is no backend to deploy, no API key in
the bundle and no server to keep running.

The build reads the contract address out of `deployments/studionet.json`,
which is committed to the repository. So the console a deployment serves is
pointed at the contract that same commit records: there is no environment
variable to forget and no secret to set. `scripts/build-web.mjs` does it, and
`npm run build` runs it.

The build was checked against the deployed one: the JavaScript and CSS the
deployment serves have the same SHA-256 as the ones built and tested locally.

The contract address can also be overridden at runtime from the query string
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

```bash
python3 scripts/check_live_site.py            # the deployed console in a browser
python3 scripts/check_live_site.py --derive   # and its browser-side re-derivation
```

The browser check opens the deployed URL in Chromium, waits for the service
register to load from the live RPC, opens a service, and reads what the page
shows. It fails on any console error or uncaught page error, because a page
that renders while logging a failure is not a working page. The `--derive`
run opens the "Re-derive these numbers" tab and reads the comparison the
console draws between the contract's published figures and its own second
implementation of the accounting.
