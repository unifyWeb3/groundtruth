# Progress

The build, in order, with what each stage produced and how it was checked.

## Stage A - the contract

**Done.** The Intelligent Contract: registration with a set-once policy, the
measurement, the attribution, the SLA state machine, the ledger and the
protocol-native getters.

Checked by 53 direct-mode tests, by the Studio linter over RPC (0 errors) and
by compiling against the live GenVM runner.

The attribution protocol changed twice here, both times because the live
network found something the tests did not:

1. **The first version asked the model for everything.** On the live network
   the model read the status page differently from the provider's own
   machine-readable status, the validators disagreed, and the transaction
   ended undetermined with no record. The fix was to let the provider's
   status decide the direction of the verdict and to bind it to a quote.
2. **The second version threw the measurement away with the attribution.**
   The model reached a conclusion it could not cite, the leader correctly
   dropped the conclusion, and the validators then rejected the whole
   transaction because they could not confirm an *absence* of a conclusion.
   A verified HTTP 503 was lost because nobody could be blamed for it. The
   fix was to accept the conservative outcome: the failure is recorded
   without blame, and it counts against coverage rather than against the
   provider's uptime.

Both changes are in the test suite now, with the reason written next to the
test.

## Stage B - the tooling

**Done.** Deploy, live demo, lint, check-live, the transaction table
generator, and the shared client helpers.

- `scripts/lib/check_runner.py` compiles the contract against the live
  runner before every deployment.
- `scripts/lib/client.mjs` holds the environment loader, the fetch patch, the
  network table, fee estimation, the finalization poller and the explorer URL
  builders, plus a retry wrapper for the transport.
- `scripts/make-tx-table.mjs` generates `docs/TX_HASHES.md` from the recorded
  evidence, so the hashes in the documentation are the hashes that were
  recorded.

## Stage C - the console

**Done.** React 19, Vite 7, TypeScript. No router library, no component
library, no charting library.

Four screens: the service register, one service in full, the registration
form, the method explainer, and the labelled sample measurements. Reads need
no wallet; writes drive `window.ethereum` directly, because `genlayer-js`
exports no wallet helper.

The console re-derives every published number in the browser and shows
whether it matches the contract. 16 tests pin that second implementation of
the accounting to the contract's rules.

## Stage D - the live run

**Done.** Eight services registered against the deployed contract, ten checks
run against real public endpoints, and the rate limit demonstrated.

The live run covers every path the contract has:

| Check | What it exercises | Outcome |
| --- | --- | --- |
| JSONPlaceholder | The JSON content assertion | `UP` |
| example.com | The marker content assertion | `UP` |
| GitHub API, missing repository | `expected_status = 404` | `UP` |
| httpbin 503, no feed | The provider-fault path, warning then breach | `DOWN PROVIDER_FAULT`, state 3 |
| httpbin 503, Postman's status API | The structured status protocol | `DOWN PROVIDER_FAULT`, quote "All Systems Operational" |
| httpbin 503, Postman's status page | The model reads the page and cites it | `DOWN PROVIDER_FAULT`, quote "All Systems Operational" |
| httpbin 503, Postman's incident history | A feed with nothing citable | `DOWN UNVERIFIABLE`, no blame |
| An `.invalid` host | The unreachable path | `UNVERIFIABLE` |

## Stage E - the documentation and the submission

**Done.** `README.md`, `docs/ARCHITECTURE.md`, `docs/JUDGES.md`,
`docs/TX_HASHES.md`, `docs/DEPLOYMENTS.md`, `docs/COST.md`, `research.md`,
`benchmark.md`, `decision.md`, `PRD.md`, and the Portal submission text in
`docs/PORTAL_SUBMISSION.md`.

The Portal's field limits were read out of its own form bundle and its live
configuration, not guessed, and `scripts/check_submission.py` measures the
submission text against them and checks the evidence URLs against the
Portal's patterns. It exits 0.

## Stage F - the publication

**Done.** The repository is public at
<https://github.com/unifyWeb3/groundtruth>, the console is deployed to
Vercel and reads the live contract over the public RPC without a wallet.

What was checked, and how:

| Check | Command | Result |
| --- | --- | --- |
| The published numbers match an independent re-derivation | `node scripts/check-live.mjs` | exits 0 |
| The deployed console works in a browser | `python3 scripts/check_live_site.py` | no console errors, no page errors |
| The console's own re-derivation agrees with the contract | `python3 scripts/check_live_site.py --derive` | every quantity matches |
| The deployment serves the tested bytes | SHA-256 of the live JS and CSS against the local build | identical |
| The submission fits | `python3 scripts/check_submission.py` | exits 0 |

## What is deliberately not there

- **A `PLANNED` live case.** No provider had an active maintenance window
  during the run, so a `PLANNED` verdict could not be produced truthfully
  today. The path is covered by the test suite and the documentation says so
  rather than faking it.
- **A scheduled runner.** Groundtruth is called, not self-running. There is
  no cron job and no background worker, which is why the deployment costs
  nothing to keep alive.
- **A backend for the console.** It reads the public RPC from the browser.
