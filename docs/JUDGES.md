# For the judges

Five things to look at, and what each one is supposed to show.

## 1. It is a real Intelligent Contract

`contracts/groundtruth.py` is a GenLayer Intelligent Contract: it fetches
over HTTP from inside the VM, it asks the network's model a question, and it
puts both through the non-deterministic agreement primitives.

It is deployed and live:

- Contract: `0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982`
- Deploy transaction: `0x49ede442432787ec2d2ea33cd8176c8eda06c1497748e16542283dda59b53476`
- Network: GenLayer Studionet, chain 61999
- Explorer: <https://explorer-studio.genlayer.com/address/0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982>
- Studio: <https://studio.genlayer.com/?import-contract=0x77d970EBc55d4e02b95DcfA8D4B4259Dbcb3F982>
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
| When the evidence is missing | The failure is recorded **without blame**. It counts against **coverage**, and the credit is withheld because coverage is short. **The measurement survives.** | Fail closed to a review state with 0 credit - the measurement is lost too. |
| Money | None. No escrow, no pool, no bond, no appeal window, no provider onboarding. | Escrow, pools and challenge windows. |
| The numbers | Re-derived in the reader's browser; the console says whether they match the contract's. | Displayed. |
| Cost to the dependency | A rate limit **proven live**: three concurrent transactions from three accounts, exactly one accepted and two refused. | Not stated. |

The live run demonstrates the row that matters most. Check #9 pairs a
failing endpoint with a feed that says nothing citable. The failure is
recorded, the verdict is `UNVERIFIABLE`, the coverage figure falls to 0, the
credit is 0 and the service state is `WARNING` - and **the ledger still has
the measurement**. Nobody is blamed for a failure that could not be proven,
and the failure is not laundered into a success either.

`benchmark.md` §4a has the full comparison, including the corrections an
earlier version of that document needed.

## 2. The hard part is a reading problem, and the reading is constrained

The interesting decision in Groundtruth is not "is the endpoint up". It is
**"is this failure the provider's fault, or work they announced in advance"**.
That needs a model reading a status page, and a model is not something you
can trust with a blame decision.

So the contract uses two layers, and the validators check both:

- **The provider's machine-readable status decides the direction.** When the
  feed is a Statuspage-compatible document, it publishes an overall
  indicator and the incidents and maintenance windows that are still open.
  Those are facts. The model cannot contradict them: if it reads the feed
  differently, the failure is recorded without blame rather than blamed on
  either side.
- **The quote binds the verdict to the page.** Whatever the verdict, the
  leader has to cite a piece of the feed, and the validators look for that
  quote in their own copy. A quote that is not really there is rejected.

The live run shows both working. Check #7 reads Postman's status API, which
publishes `{"indicator": "none", "description": "All Systems Operational"}`
while HTTPBin answers 503. The recorded verdict is `PROVIDER_FAULT`, the reason
code is `COMPONENTS_OPERATIONAL`, and the quote is `All Systems Operational` -
the provider's own words, checked by the validators against their own copy of
the page.

Check #8 is the same verdict reached the other way: Postman's status *page*
rather than its status API, so there is no machine-readable status to read and
the model has to do the reading. It came back with the same quote and the same
verdict, under the reason code `ALL_SYSTEMS_OPERATIONAL_UNANNOUNCED_FAIL`. Two
different paths to the same answer, both with the evidence attached.

The live run also shows the case where the evidence is not there. Check #9
pairs the same failing endpoint with Postman's incident *history* feed,
which says nothing about the present. There is no citable conclusion, so the
failure is recorded with no attribution, under the reason code
`NO_COVERING_STATUS`. It is in the ledger, it counts against coverage, and
nobody is blamed.

And the case where the endpoint is simply not there: check #10 points the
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

## 3. The tests are the argument

`tests/test_groundtruth.py` runs the real contract code in direct mode: the
non-deterministic boundaries (the web fetch and the model) are mocked, the
contract logic is not. 53 tests.

They are not decoration. Each one exists because something could go wrong:

| What is tested | Why it matters |
| --- | --- |
| The provider's status overrules the model | A model that reads the feed differently must not get to blame anybody. |
| A quote that is not in the feed is not published | A leader cannot assert evidence it does not have. |
| A quote survives punctuation and case differences | Two copies of a page differ in formatting. The evidence check must survive that. |
| A verdict with no verifiable quote is dropped, and the failure is still recorded | An opinion is not evidence, and a measurement is not the same as an attribution. |
| The validators accept the conservative outcome | Losing a verified measurement because an attribution could not be proven would be the wrong trade. |
| A 404 that was promised is `UP` | Otherwise every honest API would look broken. |
| A planned window is billable but is not a fault | Otherwise a provider could silence an SLA by announcing maintenance. |
| An unreachable endpoint does not count against uptime | Not knowing is not evidence of failure. |
| The rate limit refuses a second check | A third party's API must not be hammered. |
| The service limits hold | One owner cannot fill the registry. |
| The credit arithmetic | A published number has to be right. |

The frontend has its own 16 tests, over the browser-side re-derivation, so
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
npm run test     # 53 contract tests, 16 console tests
npm run build    # the console's production build
npm run verify   # all three
```

There is a CI workflow that runs exactly those. The contract compiles against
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
