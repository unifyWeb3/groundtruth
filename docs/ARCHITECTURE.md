# Architecture

## The shape of the thing

```
  owner                    anyone
    |                         |
    | register_service        | run_check
    v                         v
+--------------------------------------------------+
|  Groundtruth Intelligent Contract                |
|                                                  |
|   policy (set once)      ledger (append only)    |
|   - expected_status      - id, ts, status        |
|   - marker / json_path   - attribution, reason   |
|   - target, min_checks   - quote, incident_id    |
|   - confirm_failures     - digest                |
|   - min_interval         - state at the time     |
|   - credit terms                                |
+--------------------------------------------------+
    |                    |                   |
    | strict_eq          | run_nondet        | arithmetic
    v                    v                   v
  validators         leader + model      deterministic
  fetch the          fetch the feed,      accounting,
  endpoint           read it, cite it      state machine
```

Three properties do all the work.

**The contract never trusts a number it was handed.** Every measurement is
taken by the validators themselves, from their own nodes, and agreed through
the equivalence principle. A caller cannot say "this endpoint is fine".

**The model never decides what happened.** The model reads a provider's
status feed and supplies wording. The *direction* of a verdict comes from the
provider's own machine-readable status where there is one, and the *binding*
comes from a quote the validators look for in their own copy of the page.

**A failure to prove is not a failure to measure.** If the attribution cannot
be verified, the failure is recorded without blame and counts against
coverage. Throwing the measurement away would lose a fact every validator
agreed on.

## The contract

`contracts/groundtruth.py`, one file, roughly 1,700 lines.

### Storage

| Slot | Type | Meaning |
| --- | --- | --- |
| `checks` | `DynArray` | The append-only ledger of check records. |
| `max_checks_total` | `u256` | The cap on the ledger, set at construction. |
| `service_count` | `u256` | How many services exist. |
| `service_name/url/status_url/owner/policy` | `TreeMap` | The set-once registration. |
| `service_state/fail_streak/breach_count` | `TreeMap` | The SLA state machine. |
| `service_created_at/last_check_at/retired` | `TreeMap` | The timestamps and the retirement flag. |
| `checks_total/up/fault/planned/unverifiable` | `TreeMap` | The counters the accounting is made of. |
| `owner_service_count` | `TreeMap` | How many services one owner holds. |

Every read goes through `_read(mapping, key, default)`, because
`TreeMap.__getitem__` raises `KeyError` for a slot that was never written and
"this service has no failures yet" is not an error.

Limits: `MAX_SERVICES_PER_OWNER = 10`, `MAX_SERVICES_TOTAL = 200`,
`max_checks_total` is set at construction (1,000 in the deployment).

### The policy

A policy is a JSON object, stored exactly as given. Unknown fields are
rejected, so a typo cannot be silently ignored.

| Field | Range | Meaning |
| --- | --- | --- |
| `expected_status` | 100-599 | The status code a healthy answer has. |
| `marker` | any string | Text the body has to contain (case-insensitive). |
| `json_path` / `json_equals` | any strings | A dotted path into the JSON body and the value it has to have. |
| `target_uptime_bps` | 0-10000 | The uptime the service is held to. |
| `min_checks` | 1-1000 | Below this, no verdict is published. |
| `min_coverage_bps` | 0-10000 | How conclusive the checks have to be. |
| `confirm_failures` | 1-10 | Consecutive provider faults before a breach. |
| `min_interval_seconds` | 30-86400 | The rate limit. |
| `credit_bps_per_point` | 0-10000 | Credit per point of shortfall. |
| `max_credit_bps` | 0-10000 | The cap on the credit. |
| `monthly_fee_wei` | any | The amount the credit is calculated against. |

`expected_status` is what makes a 404 a healthy answer when the dependency
promised 404, and a failure when it did not. Without it, every non-2xx would
be an outage, which would be a lie about half the APIs in the world.

### The measurement

`run_check(service_id)`:

1. The service has to exist and must not be retired.
2. The rate limit is checked: `now - last_check_at < min_interval_seconds`
   raises a `UserError`. This is per service, not per caller.
3. `derive_status()` fetches the endpoint and compares the answer with the
   policy. It returns `{status, reason}`.
4. `gl.eq_principle.strict_eq(derive_status)` puts that derivation to the
   validators. If they do not all reach the same answer, the transaction ends
   undetermined and nothing is recorded.
5. If the status is `DOWN`, the failure is attributed (below). Without a feed,
   or with a feed that cannot be read, the failure is recorded without blame.
6. The accounting runs. It is deterministic and happens after consensus.
7. The record is appended to the ledger with a digest.

### The attribution

This is the part that needed the most care, and the part that changed twice
because the live network found problems the tests did not.

**Layer 1 - the provider's machine-readable status.** A Statuspage-compatible
feed publishes an overall `status.indicator` and the incidents and maintenance
windows that are still open. Those are facts:

| What the provider announces | Verdict |
| --- | --- |
| An open **incident**, whatever its own status says (`in_progress` included) | `PROVIDER_FAULT`. The provider is in an incident. |
| A maintenance window `in_progress` or `verifying` | `PLANNED`. The provider scheduled the work and it is happening. |
| An incident **and** a maintenance in progress | Nobody is blamed: the feed is ambiguous (`AMBIGUOUS_PROVIDER_STATUS`). |
| Nothing open, and the indicator is anything other than `maintenance` | `PROVIDER_FAULT`. The provider publishes that it is operational, so the failure is unannounced. |
| The indicator is `maintenance` | `PLANNED`. |

A maintenance that is only *scheduled* for later does not excuse a failure
that is happening now, and a resolved incident explains nothing.

Two limits of this layer are worth stating plainly. First, the rule reads the
provider's status document; it does not bind an incident to the failing
endpoint, because a Statuspage feed does not say which of its components a
third-party URL belongs to. An open incident anywhere in the feed therefore
explains any failure of that provider's service. Second, the indicator is
taken as it is: any value other than `maintenance` counts as "the provider
publishes that it is operational", including `minor`, `major` and `critical`.
The contract does not attempt to grade a provider's severity scale.

The model cannot contradict this. If it reaches a different conclusion - and
`UNVERIFIABLE` counts as a different conclusion - the failure is recorded as
unattributed with the reason code `CONTRADICTED_BY_PROVIDER_STATUS`: nobody
is blamed for a disagreement. The reason code the model supplies is kept only
if it looks like a code (`[A-Z0-9_]{1,40}`); otherwise the contract uses its
own.

**Layer 2 - the quote.** Whatever the verdict, the leader has to cite a piece
of the feed. The quote is checked in the leader's own copy before it is
published, and the validators look for it in their own copy. A quote that is
not really there is not accepted, so a leader cannot assert evidence it does
not have.

On a structured feed the quote is bound to the entry that supports the
verdict: a maintenance window for `PLANNED`, an open incident for
`PROVIDER_FAULT`, and the provider's own status line when nothing is open. It
is never bound to the model's wording.

**The page is canonicalized first.** Status pages are HTML or RSS. The model
is shown the words, not the markup: in GitHub's status page the current status
sits 55,000 characters into the markup, so a raw slice of it never reaches the
part that matters. `_page_text` strips the scripts, the styles and the tags,
and unescapes the entities. The same canonical text is used by the leader and
by the validators, so a quote copied off the visible page is found in their
copy too. A 173 KB HTML page becomes 22 KB of text and the status line moves
from character 55,853 to character 4,678.

The offsets in this section were measured once against the live pages on
2026-12-03, with the same canonicalisation the contract uses. They are a
record of what the pages looked like that day, not a property of them: the
pages change, so the numbers move. What does not change is the shape of the
problem - the deciding part of a status page sits far past the start of the
document.

The minimum length of a quote is checked **after** the canonicalization, not
before: eight punctuation marks and one letter normalize to a single
character, and a single character is present in every page there is.

**The evidence has to be about the present.** A quote is evidence for a claim
about *now*, so a quote about another day is not evidence for this one. The
contract reads the dates out of the feed, finds the one that belongs to the
entry the quote comes from, and refuses a verdict whose receipt is older than
a week (`STALE_EVIDENCE`). A date in the future is refused as well
(`EVIDENCE_NOT_CURRENT`): a plan does not explain a failure that is happening
now, which is the same rule the structured path applies to a maintenance
window that is only scheduled for later.

The rule refutes staleness rather than proving currency. A feed that dates
nothing - a rendered status page whose current banner carries no timestamp -
gives the contract no ground to refuse it on, and a quote out of it still
stands. Both the leader and the validators apply the rule, each in its own
copy of the feed, so a feed that changes between the two fetches cannot smuggle
an old entry past the check.

The rule applies to the unstructured path only. On the structured path the
provider's own machine-readable status *is* the current claim: "there is an
open incident" is the provider saying it is happening now, and dating that
entry would refuse a long-running incident that really is still open.

This is the fourth hole the live network found, and the subtlest one: the
quote was real. It was really in the feed, the validators really found it in
their own copy, and it was published as the explanation for a failure that was
happening now. It was an incident from three months earlier, quoted out of the
provider's incident archive.

**An injected instruction is not evidence.** A page can try to talk to the
model instead of describing a service. Before an unstructured feed reaches the
model, every sentence that addresses the model is removed
(`_injected_segments`), and a feed that carries such a sentence is not used
at all: there is no way to tell an announcement from an instruction on it, so
nobody is blamed (`FEED_CONTAINS_INSTRUCTIONS`). On a structured feed the
direction is decided by the provider's own fields, so an injected sentence
cannot change the verdict.

**The degradation is part of the protocol.** A validator that cannot confirm
a *conclusion* rejects it. The contract catches that and records the failure
**without blame** (`ATTRIBUTION_NOT_CORROBORATED`), so the measurement every
validator agreed on survives. A validator that cannot confirm an *absence of a
conclusion* accepts it. Either way, a failure to prove blame never turns a
measurement into a success, and never counts against the provider's uptime.
This distinction was learned the hard way: the first live run lost a verified
HTTP 503 measurement because the model could not cite a conclusion, and the
validators threw the whole transaction away with it. The non-corroboration
path itself is covered by the test suite - no record in the live ledger
carries that code, because in every live case the model abstained before the
validators had anything to reject.

**No evidence, no blame.** The cases in which nobody is blamed are all
decided before the model is asked anything, or on its own answer:

| Case | Reason code |
| --- | --- |
| No feed configured | `NO_STATUS_FEED` |
| The feed cannot be fetched | `STATUS_FEED_UNAVAILABLE` |
| The feed answers with an error | `STATUS_FEED_HTTP_<code>` |
| The feed is empty | `STATUS_FEED_EMPTY` |
| The evidence the model cited is about another day | `STALE_EVIDENCE` |
| The evidence the model cited is about a plan for later | `EVIDENCE_NOT_CURRENT` |

A feed that answers with an error is refused on purpose: it can still carry a
stale document, and a stale document is not evidence about the provider's
present state.

The first four are decided before the model is asked anything at all; the last
two are decided on the model's answer. The contract also has no-blame paths
that are decided on the model's own output - `MODEL_UNAVAILABLE`,
`INVALID_VERDICT`, `QUOTE_MISSING`, `QUOTE_CONTAINS_INSTRUCTIONS`,
`FEED_CONTAINS_INSTRUCTIONS`, `CONTRADICTED_BY_PROVIDER_STATUS`,
`AMBIGUOUS_PROVIDER_STATUS`, `ATTRIBUTION_NOT_CORROBORATED`,
`EVIDENCE_NOT_LOCATED` and `UNATTRIBUTED` - and every one of them leaves the
same thing behind: the failure is recorded, nobody is blamed, and it counts
against the coverage figure.

### The accounting

| Outcome | Counter | Uptime | Coverage | State |
| --- | --- | --- | --- | --- |
| `UP` | `checks_up` | counts | counts | `HEALTHY`, streak reset |
| `DOWN` + `PROVIDER_FAULT` | `checks_fault` | counts against | counts | streak +1; `BREACHED` at the threshold, otherwise `WARNING` |
| `DOWN` + `PLANNED` | `checks_planned` | counts against | counts | `WARNING`, streak reset |
| `UNVERIFIABLE` (or a `DOWN` that could not be attributed) | `checks_unverifiable` | does not count | counts against | `WARNING`, streak unchanged |

```
billable   = up + fault + planned
uptime_bps = up * 10000 // billable
coverage_bps = (total - unverifiable) * 10000 // total
enough_evidence = billable > 0 and billable >= min_checks and coverage_bps >= min_coverage_bps
credit_bps = min(max_credit_bps, (target - uptime) * credit_bps_per_point // 100)
```

If there is not enough evidence, the contract publishes **no verdict and no
credit**. That is the honest answer: a contract that has measured twice is
not entitled to say anything about a 99.99% SLA.

`min_checks` counts **conclusive** checks only. A check that could not be
reached, and a failure that could not be attributed, is not a measurement of
the service: it counts against coverage, and it does not count towards the
minimum. A run of failures that nobody could be blamed for therefore never
buys a verdict.

Wei amounts are published twice: as a JSON number, and as an exact decimal
string (`monthly_fee_wei_str`, `credit_amount_wei_str`). A JSON number is an
IEEE-754 double in every reader, so a fee above 2^53 wei would not survive
the trip. The console does the arithmetic with `BigInt`.

The ledger is shared, so one *service* cannot take all of it: a service may
hold at most `max(10, max_checks_total // 10)` records. The rate limit and the
transaction fee bound how fast the ledger can be spent.

**Known limitation: the cap is terminal, not graceful.** There is no eviction
and no rotation, so once the ledger is full, `run_check` reverts for every
service and for every caller, and no service can be measured again. One
*owner* may register ten services and take all of it; the only cost to an
attacker is the transaction fee. A registry that is meant to stay open
forever needs a rotating or evictable ledger, and this one does not have one.

### The getters

Protocol-native getters, so another contract can branch without parsing
anything: `get_health`, `get_verdict`, `get_measured_uptime_bps`,
`get_coverage_bps`, `get_credit_bps`, `get_credit_amount_wei`. Plus the
record getters `get_service`, `get_checks`, `get_check`, `get_services`,
`get_service_count`, `get_check_count`.

## The console

`web/`, React 19 + Vite 7 + TypeScript. No router library, no component
library, no charting library: a hash router is 40 lines, and the two charts
in the product are one bar and one number.

- **Reads need no wallet.** A public client reads the contract over the
  public RPC. The console is useful to a reader who has no wallet at all.
- **Writes need one.** `genlayer-js` exports no wallet helper, so the console
  drives `window.ethereum` itself: `eth_requestAccounts` to connect,
  `eth_sendTransaction` to sign, `wallet_switchEthereumChain` to move the
  wallet onto Studionet.
- **The numbers are re-derived in the browser.** `web/src/lib/derive.ts` is a
  second implementation of the contract's accounting. The console shows the
  published figure and the re-derived one side by side and says whether they
  match. A reader can check the arithmetic instead of taking it on trust.
- **The contract address is overridable** from the query string or local
  storage, so the same build can be pointed at any deployment.

## The tooling

| Script | What it does |
| --- | --- |
| `scripts/deploy.mjs` | Compiles against the live runner, deploys, records the address and the transaction. |
| `scripts/live-demo.mjs` | Runs the real flows against the deployed contract and writes `evidence/live-runs.json`. |
| `scripts/check-live.mjs` | Re-derives every published number from the public RPC without a wallet and exits non-zero if anything disagrees. It also checks the recorded protocol outcomes - who was blamed, who was not, and what each record carries. |
| `scripts/lint.mjs` | Lints the contract with the Studio linter over RPC. |
| `scripts/call.mjs` | Calls any view method from the command line. |
| `scripts/check_submission.py` | Measures the Portal submission text against the Portal's own limits and checks the URLs it carries. |
| `scripts/check_live_site.py` | Opens the deployed console in a real browser and checks it against the live contract. |
| `scripts/lib/check_runner.py` | Compiles the contract against the live GenVM runner. |

`scripts/lib/client.mjs` holds the shared parts: the environment loader, the
fetch patch (the hosted RPC answers 403 to requests without a browser-ish
User-Agent, and DNS in this sandbox sometimes hands out dead IPv6 routes), the
network table, fee estimation, the finalization poller and the explorer URL
builders.
