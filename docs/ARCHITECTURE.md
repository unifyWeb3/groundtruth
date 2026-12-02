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

`contracts/groundtruth.py`, one file, roughly 1,150 lines.

### Storage

| Slot | Type | Meaning |
| --- | --- | --- |
| `services` | `DynArray` | The append-only ledger of check records. |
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
`MAX_CHECKS_TOTAL` is set at construction (1,000 in the deployment).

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
5. If the status is `DOWN` and a status feed is configured, the failure is
   attributed (below). Without a feed, the failure is a provider fault.
6. The accounting runs. It is deterministic and happens after consensus.
7. The record is appended to the ledger with a digest.

### The attribution

This is the part that needed the most care, and the part that changed twice
because the live network found problems the tests did not.

**Layer 1 - the provider's machine-readable status.** A Statuspage-compatible
feed publishes an overall `status.indicator` and the incidents and
maintenance windows that are still open. Those are facts:

| Indicator | Open windows | Verdict |
| --- | --- | --- |
| `none` | - | `PROVIDER_FAULT`. The provider publishes that nothing is wrong, so the failure is unannounced. |
| anything else | a scheduled or in-progress maintenance | `PLANNED`. The provider announced the work in advance. |
| anything else | an open incident, no maintenance | `PROVIDER_FAULT`. Something is announced, but it is not planned work. |

The model cannot contradict this. If it reaches a different conclusion, the
failure is recorded as unattributed with the reason code
`CONTRADICTED_BY_PROVIDER_STATUS`: nobody is blamed for a disagreement.

**Layer 2 - the quote.** Whatever the verdict, the leader has to cite a piece
of the feed. The quote is checked in the leader's own copy before it is
published, and the validators look for it in their own copy. A quote that is
not really there is not accepted, so a leader cannot assert evidence it does
not have.

**The page is canonicalized first.** Status pages are HTML or RSS. The model
is shown the words, not the markup: in GitHub's status page the current status
sits 55,000 characters into the markup, so a raw slice of it never reaches the
part that matters. `_page_text` strips the scripts, the styles and the tags,
and unescapes the entities. The same canonical text is used by the leader and
by the validators, so a quote copied off the visible page is found in their
copy too. A 173 KB HTML page becomes 22 KB of text and the status line moves
from character 55,853 to character 4,678.

**The feed is fenced.** It is passed to the model as untrusted data, with an
explicit instruction to ignore anything in it that looks like an instruction.
That is defence in depth; the quote protocol is the defence.

**The degradation is part of the protocol.** A validator that cannot confirm
a *conclusion* rejects it, and the transaction ends undetermined: no blame is
published. A validator that cannot confirm an *absence of a conclusion*
accepts it, and the failure is recorded without blame. This distinction was
learned the hard way: the first live run lost a verified HTTP 503 measurement
because the model could not cite a conclusion, and the validators threw the
whole transaction away with it.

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
enough_evidence = total >= min_checks and coverage_bps >= min_coverage_bps
credit_bps = min(max_credit_bps, (target - uptime) * credit_bps_per_point // 100)
```

If there is not enough evidence, the contract publishes **no verdict and no
credit**. That is the honest answer: a contract that has measured twice is
not entitled to say anything about a 99.99% SLA.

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
| `scripts/check-live.mjs` | Re-derives every published number from the public RPC without a wallet and exits non-zero if anything disagrees. |
| `scripts/lint.mjs` | Lints the contract with the Studio linter over RPC. |
| `scripts/call.mjs` | Calls any view method from the command line. |
| `scripts/lib/check_runner.py` | Compiles the contract against the live GenVM runner. |

`scripts/lib/client.mjs` holds the shared parts: the environment loader, the
fetch patch (the hosted RPC answers 403 to requests without a browser-ish
User-Agent, and DNS in this sandbox sometimes hands out dead IPv6 routes), the
network table, fee estimation, the finalization poller and the explorer URL
builders.
