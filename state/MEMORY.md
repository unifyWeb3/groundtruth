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
| Contract | `0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488` |
| Deploy transaction | `0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e` |
| Fallback network | Studio Next, chain 61997 |
| Console | <https://groundtruth-oxunify.vercel.app> (Vercel, static, no server) |
| Repository | <https://github.com/unifyWeb3/groundtruth> (public, branch `master`) |
| Live evidence | see `evidence/live-runs.json` - 30 transactions, 18 ledger records, 10 services |

## What is verified

| Check | Command | Result |
| --- | --- | --- |
| Contract tests | `python3 -m pytest tests/test_groundtruth.py -q` | 71 passed |
| Console tests | `npm --prefix web run test` | 21 passed |
| Contract lint | `node scripts/lint.mjs` | 0 errors |
| Console typecheck | `npm --prefix web run typecheck` | clean |
| Console build | `npm run build` (reads `deployments/studionet.json`) | succeeds |
| Live runner compile | `python3 scripts/lib/check_runner.py contracts/groundtruth.py` | SCHEMA OK |
| Live re-derivation | `node scripts/check-live.mjs` | exits 0 |
| Deployed console | `python3 scripts/check_live_site.py --derive` | no console errors, re-derivation matches |
| Submission limits | `python3 scripts/check_submission.py` | exits 0, every field within its limit |

The full suite is `npm run verify` (lint, tests, build).

## Decisions that are settled

1. **The product is Groundtruth**: an Intelligent Contract that measures
   whether a dependency behaves as its owner claims, and attributes a failure
   to the provider or to announced maintenance, with receipts.
2. **Studionet is the deployment target** (chain 61999, RPC
   `https://studio.genlayer.com/api`). Studio Next is the fallback.
3. **The attribution is three layers**: the provider's machine-readable status
   decides the direction of the verdict, a quote the validators find in
   their own copy of the page binds it to the evidence, and the receipt has
   to be about the present.
4. **An unverifiable attribution does not discard the measurement.** The
   failure is recorded without blame and counts against coverage. This was
   learned from a live run that lost a verified HTTP 503 measurement.
5. **A quote is only published if it is really in the feed.** The leader
   checks it in its own copy first; the validators check it in theirs.
6. **The feed is canonicalized before the model sees it.** HTML and RSS are
   stripped to their visible text, because the evidence often sits far outside
   a raw slice of the markup.
7. **The model is shown the fields that decide the case.** On a structured
   feed the contract projects the overall status, the open incidents, the open
   maintenance windows and the components that are not operational into the
   document's own shape; on a long unstructured page it puts the status-like
   sentences in front of the excerpt. The live run found that the status line
   in Postman's `summary.json` sits at character 14,344 of 14,370, and a raw
   slice hid it.
8. **The evidence has to be about the present.** The contract dates the
   receipt it accepts and refuses one that is older than a week
   (`STALE_EVIDENCE`) or dated for later (`EVIDENCE_NOT_CURRENT`). The live
   run found the hole: the model quoted a real three-month-old incident out
   of the provider's incident archive. The rule refutes staleness rather than
   proving currency - a feed that dates nothing is not shown to be stale.
9. **`expected_status` is part of the policy.** A 404 that was promised is a
   healthy answer.
10. **The contract holds no funds.** The credit entitlement is a published
    number another contract can read.
11. **The console reads without a wallet** and re-derives the contract's
    arithmetic in the browser.
12. **The product patterns came from `steward`**, rebuilt in a different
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

1. Tag `v1.0` on the final commit and push the tag. The tag's annotation
   names the Vercel deployment built from that commit, the contract address
   and the deploy transaction.
2. The Portal form still needs the launch post: paste the published X post
   URL into `demo_video_url` and into the links in
   `docs/PORTAL_SUBMISSION.md`. Everything else in that file is filled in and
   measured against the Portal's own limits.

## The last deployment

- Console: <https://groundtruth-oxunify.vercel.app>
- The project is Git-linked to `unifyWeb3/groundtruth` on `master`, so every
  push builds a new production deployment. The id of the one built from the
  tagged commit is in the tag's annotation; the history is in
  `docs/DEPLOYMENTS.md`.
- The check that the deployment is the tested one: fetch `/` and the three
  files under `/assets/`, and compare their SHA-256 with `web/dist/assets/`.
  They must match byte for byte.

## Known limitations

- No provider had an active maintenance window during the live run, so the
  `PLANNED` path is covered by tests and not by live evidence.
- The freshness rule is covered by tests and not by live evidence. In the
  final run the model abstained on the incident archive five times out of
  five, so the rule never had to fire.
- The validator non-corroboration path (`ATTRIBUTION_NOT_CORROBORATED`) was
  not reached by the live run either: no ledger record carries that code. It
  is covered by tests.
- The ledger cap is terminal, not graceful. One *service* cannot take it all
  (a tenth of the ledger), but one owner may register ten services and take
  all of it; after that no service can be measured again. The only cost to an
  attacker is the transaction fee.
- The published SLA state is the classification of the latest check, not a
  latch: an unattributed failure after a breach returns the service to
  `WARNING`. `breach_count` and the credit are unchanged.
- A check takes about 45-65 seconds, measured. It is not a fast call.
- The measurement is only as good as the endpoint that was checked.
- The freshness rule catches evidence that is demonstrably dated to another
  day. It cannot catch an undated quote that happens to sit next to a dated
  entry - the contract can refute staleness, not prove currency.
- The structured path reads the provider's status document; it does not bind
  an open incident to the failing endpoint, because a Statuspage feed does not
  say which component a third-party URL belongs to.
- The SLA-credit lane is occupied (SLA Uptime Credit Console, SLA Court,
  UptimeProof, SLAWatch). `benchmark.md` §4a says so honestly and lists
  where Groundtruth differs.
