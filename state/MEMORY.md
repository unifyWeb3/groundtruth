# State

Read this first when picking the work up. It says what is true, not what is
planned.

## Where the work is

- Repository root: `/home/unify/cd`
- Branch: `master`
- Contract: `contracts/groundtruth.py`
- Contract tests: `tests/test_groundtruth.py`
- Console: `web/`
- Tooling: `scripts/`
- Live evidence: `evidence/live-runs.json`
- Deployment record: `deployments/studionet.json`

## What is deployed

| | |
| --- | --- |
| Network | GenLayer Studionet, chain 61999 |
| Contract | `0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982` |
| Deploy transaction | `0x49ede442432787ec2d2ea33cd8176c8eda06c1497748e16542283dda59b53476` |
| Fallback network | Studio Next, chain 61997 |

## What is verified

| Check | Command | Result |
| --- | --- | --- |
| Contract tests | `python3 -m pytest tests/test_groundtruth.py -q` | 53 passed |
| Console tests | `npm --prefix web run test` | 16 passed |
| Contract lint | `node scripts/lint.mjs` | 0 errors |
| Console typecheck | `npm --prefix web run typecheck` | clean |
| Console build | `npm --prefix web run build` | succeeds |
| Live runner compile | `python3 scripts/lib/check_runner.py contracts/groundtruth.py` | SCHEMA OK |
| Live re-derivation | `node scripts/check-live.mjs` | exits 0 |

## Decisions that are settled

1. **The product is Groundtruth**: an Intelligent Contract that measures
   whether a dependency behaves as its owner claims, and attributes a failure
   to the provider or to announced maintenance, with receipts.
2. **Studionet is the deployment target** (chain 61999, RPC
   `https://studio.genlayer.com/api`). Studio Next is the fallback.
3. **The attribution is two layers**: the provider's machine-readable status
   decides the direction of the verdict, and a quote the validators find in
   their own copy of the page binds it to the evidence.
4. **An unverifiable attribution does not discard the measurement.** The
   failure is recorded without blame and counts against coverage. This was
   learned from a live run that lost a verified HTTP 503 measurement.
5. **A quote is only published if it is really in the feed.** The leader
   checks it in its own copy first; the validators check it in theirs.
6. **The feed is canonicalized before the model sees it.** HTML and RSS are
   stripped to their visible text, because the evidence often sits far outside
   a raw slice of the markup.
7. **`expected_status` is part of the policy.** A 404 that was promised is a
   healthy answer.
8. **The contract holds no funds.** The credit entitlement is a published
   number another contract can read.
9. **The console reads without a wallet** and re-derives the contract's
   arithmetic in the browser.
10. **The product patterns came from `steward`**, rebuilt in a different
    domain with no code, naming or branding taken. The credit is in the
    README.

## The environment, as it actually behaves

- The hosted RPC answers **403** to requests without a browser-ish
  User-Agent. Every fetch is patched with one.
- DNS in this sandbox sometimes hands out dead IPv6 routes, so the DNS
  result order is pinned to IPv4 first.
- The RPC occasionally refuses connections for a few seconds. The scripts
  retry the transport rather than losing a twenty-minute run.
- `genlayer-js` exports **no wallet helper**. `createClient({chain, account:
  "0x…"})` makes the SDK route `eth_sendTransaction` to `window.ethereum`,
  which is how the console signs.
- The GenVM runner needs a **blank line** after the dependency header, and a
  comment there fails with `invalid_contract runner malformed`.
- `gl.vm.run_nondet_unsafe` does not exist on this runner.
- A web response has `.status`, `.body` and `.headers`, not `.status_code`.
- The direct-mode test suite resolves the GenVM version over the network
  unless it is pinned. `tests/conftest.py` pins it to the newest complete
  release in the local cache, which takes the suite from 27 minutes to 4
  seconds and makes it runnable offline.

## What is left to do

1. Generate `docs/TX_HASHES.md` from the final evidence.
2. Commit and push, create the public repository, tag `v1.0`.
3. Deploy the console and check it against the live contract.
4. Write the Portal submission text within the discovered character limits.

## Known limitations

- No provider had an active maintenance window during the live run, so the
  `PLANNED` path is covered by tests and not by live evidence.
- A check takes 45-90 seconds. It is not a fast call.
- The measurement is only as good as the endpoint that was checked.
