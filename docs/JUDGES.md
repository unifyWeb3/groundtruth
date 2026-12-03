# For the judges

Five things to look at, and what each one is supposed to show.

## 1. It is a real Intelligent Contract

`contracts/groundtruth.py` is a GenLayer Intelligent Contract: it fetches
over HTTP from inside the VM, it asks the network's model a question, and it
puts both through the non-deterministic agreement primitives.

It is deployed and live:

- Contract: `0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488`
- Deploy transaction: `0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e`
- Network: GenLayer Studionet, chain 61999
- Explorer: <https://explorer-studio.genlayer.com/address/0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488>
- Studio: <https://studio.genlayer.com/?import-contract=0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488>
- Console: <https://groundtruth-oxunify.vercel.app>

Every number in the console came out of that address over the public RPC.
`scripts/check-live.mjs` re-derives all of it without a wallet, and exits
non-zero if anything disagrees. `scripts/check_live_site.py` opens the
deployed console in a real browser and checks that it loads the live
contract and that its browser-side re-derivation matches the contract's
published figures.

## 1a. What makes this different from the other SLA projects

There are already several projects on the Portal that put SLA credit on
GenLayer - SLA Uptime Credit Console, SLA Court, UptimeProof, SLAWatch. It
would be easy to pretend Groundtruth is the first. It is not, and the
difference is concrete:

| | Groundtruth | The others |
| --- | --- | --- |
| What is measured | The endpoint's **own behaviour** at a moment: status code against a declared `expected_status`, plus a content assertion. | Usually what the provider's status report *declares* over a billing interval. |
| A promised 404 | `UP` - the policy says what a healthy answer looks like. | Not expressible; any non-2xx reads as an outage. |
| Who decides the verdict | The provider's **machine-readable status** decides the direction; the model supplies wording; a quote binds it to the evidence and the validators find that quote in their own copy. | The model judges the page, or judges the SLA clause text, and disagreement fails the round. |
| Evidence about another day | Refused. The contract dates the receipt it accepts, so an incident from three months ago cannot explain a failure today. | Not addressed. |
| When the evidence is missing | The failure is recorded **without blame**. It counts against **coverage**, and the credit is withheld because coverage is short. **The measurement survives.** | Fail closed to a review state with 0 credit - the measurement is lost too. |
| Money | None. No escrow, no pool, no bond, no appeal window, no provider onboarding. | Escrow, pools and challenge windows. |
| The numbers | Re-derived in the reader's browser; the console says whether they match the contract's. | Displayed. |
| Cost to the dependency | A rate limit **proven live**: three concurrent transactions from three accounts, exactly one accepted and two refused. | Not stated. |

## 2. The hard part is a reading problem, and the reading is constrained

The interesting decision in Groundtruth is not "is the endpoint up". It is
**"is this failure the provider's fault, or work they announced in advance"**.
That needs a model reading a status page, and a model is not something you
can trust with a blame decision.

So the contract uses three layers, and the validators check all of them:

- **The provider's machine-readable status decides the direction.** When the
  feed is a Statuspage-compatible document, it publishes an overall
  indicator and the incidents and maintenance windows that are still open.
  Those are facts. The model cannot contradict them: if it reads the feed
  differently, the failure is recorded without blame rather than blamed on
  either side.
- **The quote binds the verdict to the page.** Whatever the verdict, the
  leader has to cite a piece of the feed, and the validators look for that
  quote in their own copy. A quote that is not really there is rejected.
- **The receipt has to be about the present.** A quote is evidence for a
  claim about *now*. The contract reads the dates out of the feed, finds the
  one belonging to the entry the quote comes from, and refuses a receipt that
  is older than a week (`STALE_EVIDENCE`) or dated for later
  (`EVIDENCE_NOT_CURRENT`). A feed that dates nothing is not shown to be
  stale: the rule refutes staleness rather than proving currency.

The live run shows the first two layers working. Ledger record #5 reads Postman's status API,
which publishes `{"indicator": "none", "description": "All Systems
Operational"}` while Postman Echo answers 503. The recorded verdict is
`PROVIDER_FAULT`, and the quote is `All Systems Operational` - the provider's
own words, bound by the contract to the provider's own status line and
checked by the validators against their own copy of the feed. Record #6 is
the same failure again: the streak reaches the confirmation threshold, the
service state becomes `BREACHED`, and the SLA credit is published.

Ledger records #9 and #10 are the same verdict reached the other way:
Postman's status *page* rather than its status API, so there is no
machine-readable status to read and the model has to do the reading. It came
back with the quote `All Systems Operational` and the verdict
`PROVIDER_FAULT`, and the second one breached the SLA as well. Two different
paths to the same answer, both with the evidence attached.

The live run also shows the cases where the evidence is not there. Record #7
pairs the same failing endpoint with no incident feed at all: the reason is
`NO_STATUS_FEED` and nobody is blamed. Record #8 pairs it with a feed that
answers with an error: `STATUS_FEED_HTTP_503`, and nobody is blamed - a
broken feed is not evidence about the present. Records #11 and #15 to #18
pair it with Postman's incident *history* feed - five checks, because the
model is not deterministic. The archive is full of real sentences about real
events, and none of them is about today. All five checks were recorded
without blame and without a receipt, and the reason each one carries says
the same thing in the model's own words: `NO_COVERING_INCIDENT`,
`NO_MATCHING_INCIDENT`, `NO_APPLICABLE_STATUS`, `NO_CURRENT_SERVICE_STATUS`.
Record #13 pairs the endpoint with a feed that answers differently on every
request: the model read it, could not conclude anything from it (`NO_INFO`),
and the failure was recorded without blame and without a receipt.

Behind those five sits the rule that makes them safe whatever the model does.
The contract dates the receipt it accepts, so a sentence from another day
cannot be published as the explanation for a failure today. It is covered by
the test suite rather than by this run, and the distinction is stated rather
than glossed over: in this run the model abstained on its own, and the
contract's freshness rule was the backstop that did not have to fire.

The same honesty applies to one more path, and it is set out in §2b: when the
validators cannot corroborate a conclusion the model reached, the contract
records the failure without blame
(`ATTRIBUTION_NOT_CORROBORATED`), so the measurement survives. That path was
not exercised by this run either.

And the case where the endpoint is simply not there: record #12 points the
contract at an unresolvable host. The status is `UNVERIFIABLE`, the reason is
`FETCH_FAILED`, the service state stays `UNKNOWN`, and the figure the console
shows is `INSUFFICIENT_EVIDENCE` rather than a green badge. Not knowing is not
evidence of failure, in either direction.

## 2a. The hard invariants are enforced by the contract, and proved live

A rate limit is easy to claim and easy to fake. The live run proves it: three
transactions were submitted at the same moment, from three different accounts,
against the same service. The contract accepted exactly one and refused the
other two with `FINISHED_WITH_ERROR`. The limit is per service, not per
caller, so adding callers does not add requests to the dependency. All three
transactions are in `docs/TX_HASHES.md` and `scripts/check-live.mjs` checks the
group as a group: exactly one accepted, the rest refused.

## 2b. What the live run did not show

The freshness rule - a receipt has to be about the present - is covered by
the test suite and not by the live run, because in the live run the model
abstained on the incident archive before the rule had to fire. The rule
exists because an earlier build did publish a three-month-old receipt; that
build is superseded, and the run that found it is part of the development
record in `docs/PROGRESS.md`, not part of this evidence.

The same honesty applies to `PLANNED`: no provider had an active maintenance
window during the run, so a `PLANNED` verdict could not be produced
truthfully today. That path is covered by the test suite and the console
lists it among the sample measurements.

And the validator non-corroboration path - the one where the validators
reject a conclusion the model reached, and the contract records the failure
without blame - was not reached either. No record in the ledger carries
`ATTRIBUTION_NOT_CORROBORATED`, because in every case here the model
abstained before the validators had anything to reject. It is covered by the
test suite.

So three paths rest on the test suite rather than on this run: the freshness
rule, `PLANNED`, and the validator non-corroboration path. All three are
named here rather than left to be discovered.

## 3. The tests are the argument

`tests/test_groundtruth.py` runs the real contract code in direct mode: the
non-deterministic boundaries (the web fetch and the model) are mocked, the
contract logic is not. 71 tests.

They are not decoration. Each one exists because something could go wrong:

| What is tested | Why it matters |
| --- | --- |
| The provider's status overrules the model | A model that reads the feed differently must not get to blame anybody. |
| A quote that is not in the feed is not published | A leader cannot assert evidence it does not have. |
| A quote survives punctuation and case differences | Two copies of a page differ in formatting. The evidence check must survive that. |
| A quote of punctuation alone is not a quote | Eight marks and one letter normalize to one character, and one character is on every page. |
| The quote binds to the entry that supports the verdict | A maintenance window may not become the receipt for an outage the provider calls an incident. |
| A verdict with no verifiable quote is dropped, and the failure is still recorded | An opinion is not evidence, and a measurement is not the same as an attribution. |
| Evidence about another day blames nobody | A real quote out of an incident archive is real evidence about *then*, not about now. |
| Evidence dated for later blames nobody | A plan does not explain a failure that is happening now. |
| A feed that dates nothing still counts | The rule refutes staleness; it does not claim to prove currency. |
| The validators check the freshness in their own copy | The feed can change between the two fetches. |
| The validators accept the conservative outcome | Losing a verified measurement because an attribution could not be proven would be the wrong trade. |
| A failure with no feed blames nobody | No evidence is not evidence of fault. |
| A feed that answers with an error blames nobody | A stale document is not evidence about the present. |
| A feed that carries an instruction is refused entirely | A page can try to steer the model; it cannot be evidence. |
| A 404 that was promised is `UP` | Otherwise every honest API would look broken. |
| A planned window is billable but is not a fault | Otherwise a provider could silence an SLA by announcing maintenance. |
| An incident marked "in progress" is a fault | It is not planned work. |
| A scheduled maintenance does not excuse a failure now | Otherwise every outage could be called maintenance. |
| An unreachable endpoint does not count against uptime | Not knowing is not evidence of failure. |
| The minimum number of checks counts conclusive checks only | A run of failures nobody could be blamed for must not buy a verdict. |
| A wei amount above 2^53 survives as a string | A JSON number cannot hold it. |
| The rate limit refuses a second check | A third party's API must not be hammered. |
| The service limits hold | One owner cannot fill the registry. |
| The credit arithmetic | A published number has to be right. |

The frontend has its own 21 tests, over the browser-side re-derivation, so
the console's second implementation of the accounting is pinned to the same
rules.

## 4. The console tells the truth about its own numbers

The console does not display the contract's numbers and call it a day. It
recomputes every one of them from the raw ledger, in the reader's browser,
and shows the published figure next to the re-derived one with a verdict on
whether they match. `web/src/lib/derive.ts` is a second implementation of the
accounting, written from the contract's rules rather than from its output.

That is the point of the product in one screen: a number you cannot check is
a claim, not a measurement.

Two further choices in the interface are worth naming:

- **"Unverifiable" is not red.** It means "we could not tell", and it is
  styled differently from a fault on purpose. A reader who cannot tell the
  difference between "broken" and "unknown" will make the wrong decision.
- **The sample measurements page lists the cases that do not work.** The
  unverified, the unattributable and the unreachable are on the page with the
  same weight as the passing ones.

## 5. It is a repository that builds

```
npm run lint     # the Studio linter over RPC, plus the console's typecheck
npm run test     # 71 contract tests, 21 console tests
npm run build    # the console's production build
npm run verify   # all three
```

There is a CI workflow that runs those, and two more steps: the contract is
compiled against the live GenVM runner, and the whole published state is
re-derived from the public RPC. The contract compiles against
the live GenVM runner before every deployment, which is how a silent
`invalid_contract runner malformed` failure was found and then made
impossible to miss again.

## What this project does not claim

- It is not an uptime monitor. It does not ping on a schedule.
- It is not a status aggregator. It has no database of providers.
- It does not hold money. The credit entitlement is a published number that
  another contract can read; nothing is escrowed, moved or paid out here.
- One measurement is one measurement of one endpoint at one moment. It is not
  an audit of the provider.
- The model decides the verdict only where the provider publishes no
  machine-readable status. Everywhere else the provider's own status decides.
- No provider had an active maintenance window during the live run, so the
  `PLANNED` path is covered by the test suite and not by the live evidence.
  That is stated rather than faked.
- The freshness rule is covered by the test suite and not by the live run,
  for the reason given in §2b. That is stated rather than faked either.
