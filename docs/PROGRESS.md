# Progress

The build, in order, with what each stage produced and how it was checked.

## Stage A - the contract

**Done.** The Intelligent Contract: registration with a set-once policy, the
measurement, the attribution, the SLA state machine, the ledger and the
protocol-native getters.

Checked by 71 direct-mode tests, by the Studio linter over RPC (0 errors) and
by compiling against the live GenVM runner.

The attribution protocol changed four times here, each time because the live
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
3. **The third version still blamed a provider with no evidence at all.** A
   failing endpoint with no incident feed produced `PROVIDER_FAULT`, and a
   feed that answered with an error was read as if it were a document. The
   fix was the rule the project is named for: **no evidence, no blame**.
4. **The fourth version accepted a real quote about another day.** The model
   quoted a three-month-old incident out of the provider's incident archive,
   and the contract published it. The fix was to date the receipt it accepts:
   a quote has to be about the present, not merely present in the feed.

All four changes are in the test suite now, with the reason written next to
the test.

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

Five screens: the service register, one service in full, the registration
form, the method explainer, and the labelled sample measurements. Reads need
no wallet; writes drive `window.ethereum` directly, because `genlayer-js`
exports no wallet helper.

The console re-derives every published number in the browser and shows
whether it matches the contract. 21 tests pin that second implementation of
the accounting to the contract's rules.

## Stage D - the live run

**Done.** Ten services registered against the deployed contract, checks run
against real public endpoints, and the rate limit demonstrated.

The live run covers every attribution path except three, which are covered by
the test suite and named in `docs/JUDGES.md` §2b: `PLANNED` (no provider had
an active maintenance window), the freshness rule (the model abstained on the
archive every time, so the rule never had to fire), and the validator
non-corroboration path (the model abstained before the validators had
anything to reject, so no record carries `ATTRIBUTION_NOT_CORROBORATED`).

| Service | What it exercises | Outcome |
| --- | --- | --- |
| JSONPlaceholder | The JSON content assertion | `UP` |
| example.com | The marker content assertion | `UP` |
| GitHub API, missing repository | `expected_status = 404` | `UP` |
| Postman Echo 503, Postman's status API | The structured status protocol | `DOWN PROVIDER_FAULT`, quote "All Systems Operational", warning then breach, credit 3000 bps |
| Postman Echo 503, no feed | No evidence, so no blame | `DOWN UNVERIFIABLE`, no receipt |
| Postman Echo 503, a feed that answers with an error | A broken feed is not evidence | `DOWN UNVERIFIABLE`, no receipt |
| Postman Echo 503, Postman's status page | The model reads the page and cites it | `DOWN PROVIDER_FAULT`, quote "All Systems Operational", warning then breach, credit 3000 bps |
| Postman Echo 503, Postman's incident history | The archive: real sentences about another day | `DOWN UNVERIFIABLE`, no receipt, five times |
| An `.invalid` host | The unreachable path | `UNVERIFIABLE` |
| Postman Echo 503, a feed that changes per request | The model could not conclude anything from a page that moved | `DOWN UNVERIFIABLE`, no receipt |

The failing endpoint is Postman Echo, which is Postman's own public service,
and the feed paired with it is Postman's own status page. That matters: the
first live run paired a failing endpoint with a status feed published by a
different provider, and the model was right to be cautious about it.

Two services carry a published SLA credit: the one measured against the
machine-readable status feed and the one measured against the rendered status
page. Each is 3000 bps of the monthly fee, 300000 wei, published by the
contract for another contract to read. Nothing is escrowed or paid out.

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
| The console's own re-derivation agrees with the contract | `python3 scripts/check_live_site.py --derive` | the quantities shown for that service match |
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

## The fourth live run

The third live run produced a verdict the design did not want: the failure
with a machine-readable status feed came back as
`CONTRADICTED_BY_PROVIDER_STATUS`, and the blame was withheld. The cause was
a bug the tests could not see. A status feed is tens of kilobytes, and the
fields that decide the case sit at the end of it - in Postman's summary.json
the status line is at character 14,344 of 14,370 - while the contract handed
the model the first 12,000 characters of the page. The model was asked to
judge a document whose status it had never been shown.

The contract now hands the model the fields that decide the case, in the
document's own shape, so the leader and the validators read the same
material. Two regression tests cover it, and both fail when the fix is taken
out again.

## The fifth live run

The fourth live run produced a verdict that was worse than a withheld one,
because it looked right. The contract was pointed at the provider's incident
**archive**, and the model quoted a real sentence out of it - a database
incident from three months earlier - as the explanation for a failure that
was happening now.

Every check the contract had passed. The quote really was in the feed. The
validators really did find it in their own copy. And it was still about
another day. A quote proves that a sentence exists; it does not by itself
prove that the sentence is about now.

That run had a second problem of its own - it paired the failing endpoint
with another provider's feed, which is not evidence about that endpoint - and
that was fixed at the same time. The two changes are worth separating, so
the claim below is stated carefully: the archive's date was the problem the
freshness rule addresses, and the pairing was a different problem. The rule
is therefore covered by the test suite and not by the live evidence, and the
documentation says so rather than implying the live run proved it.

So the contract now dates the receipt it accepts. It reads the dates out of
the feed, finds the one belonging to the entry the quote comes from, and
refuses a verdict whose receipt is older than a week (`STALE_EVIDENCE`). A
date in the future is refused as well (`EVIDENCE_NOT_CURRENT`), because a
plan does not explain a failure that is happening now - the same rule the
structured path already applies to a maintenance window that is only scheduled
for later.

The rule refutes staleness rather than proving currency. A feed that dates
nothing - a rendered status page whose current banner carries no timestamp -
gives the contract no ground to refuse it on, and a quote out of it still
stands. That is the honest limit of the mechanism.

The rule applies to the unstructured path only. On the structured path the
provider's own machine-readable status is the current claim - "there is an
open incident" is the provider saying it is happening now - and dating that
entry would refuse a long-running incident that really is still open.

Five tests cover the rule. Three of them fail when it is taken out again, and
that was checked rather than assumed.

In the final live run the same archive was measured five times. The model
abstained every time - `NO_COVERING_INCIDENT`, `NO_MATCHING_INCIDENT`,
`NO_APPLICABLE_STATUS`, `NO_CURRENT_SERVICE_STATUS` - so every one of those
failures was recorded without blame and without a receipt. The rule was the
backstop that did not have to fire.

## The last pass - reading the claims the way a judge would

Before the submission, the judge-facing documents were read the way a judge
would read them: looking for a claim the code or the ledger does not
support. Several were found, and each one was corrected rather than
defended.

- The PRD said a service with too little evidence has the state `UNKNOWN`.
  It does not: the verdict is `INSUFFICIENT_EVIDENCE` and the published
  credit is 0, and the SLA state keeps whatever the last check set. The live
  ledger shows `WARNING` for four services whose coverage is 0.
- The PRD described a check-runner screen and a receipt export. Neither
  exists. The console has five screens, and the transaction lifecycle is
  shown for the registration write.
- One live record was given a cause the ledger does not show. Record #13
  was the model's own abstention (`NO_INFO`), not a validator
  non-corroboration. The non-corroboration path was never reached live, and
  is now named as test-only everywhere it is described.
- The ledger cap was described as protection. It is terminal: one owner can
  register ten services and fill it, and after that no service can be
  measured again. It is now stated as a limitation, in the PRD, the
  architecture, the README and the checkpoint.
- The published SLA state was described as if it latched. It does not: it
  is the classification of the latest check, so an unattributed failure
  after a breach returns the service to `WARNING`.
- The console's reason-code map carried four codes the contract cannot emit
  and was missing one it can. It now carries exactly the contract's
  vocabulary.
- The console's sample measurements still taught the retired behaviour - a
  failing endpoint with no incident feed came out as `PROVIDER_FAULT` and a
  breach. The fixtures now show what the contract does: no feed, no blame.
- The cost document quoted timing bands that nothing in the repository could
  reproduce. `scripts/measure-timing.mjs` now measures them from the chain's
  own timestamps and writes `evidence/timings.json`; the same run records
  the sender of every transaction, so the rate-limit proof can be checked
  from the evidence file instead of taken on trust.
- The Portal scoring arithmetic derived the category ceiling from the base
  formula, which does not follow from it. The two are now stated as what
  they are: a base expression and a separate cap.

Every correction above makes the claim true rather than removing the claim.
Afterwards the suite was re-run (71 contract tests, 21 console tests, lint
clean, build clean), the console was rebuilt, redeployed from the commit
that fixes all of this, and re-checked in a real browser against the live
contract. The `v1.0` tag points at that commit, and its annotation names
the Vercel deployment built from it.
