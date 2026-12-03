# Groundtruth

**Service truth with receipts.** A GenLayer Intelligent Contract that measures
whether the services your protocol depends on actually behave as their owners
claim - and, when they do not, decides whether the provider's own status
fields announce an incident, or announce work they did in advance.

The hard part of that question is a *reading* problem: the answer is on the
provider's status page, written in prose, and a model has to read it. A model
is not something you want to trust with a blame decision. So the contract does
not trust it. It constrains the model's answer with the provider's own
machine-readable status, binds it to a quote the validators check in their own
copy of the page, checks that the quote is about *now*, and refuses to publish
a blame claim it cannot prove.

And when there is no evidence at all - no feed, a feed that cannot be read, a
feed that carries an instruction instead of an announcement, an incident from
another month - it blames nobody. A failure that could not be attributed is
still a failure; it is recorded, it counts against the coverage figure, and
it is not laundered into a success either.

```
  the endpoint failed. was that the provider's fault,
  or work they announced in advance?
```

## The live deployment

| | |
| --- | --- |
| Network | GenLayer Studionet, chain 61999 |
| Contract | [`0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488`](https://explorer-studio.genlayer.com/address/0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488) |
| Deploy transaction | [`0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e`](https://explorer-studio.genlayer.com/tx/0x762619bef620c29dc0aa0f13d211f6f3209a5e468d00b16bd017776e461ad86e) |
| RPC | `https://studio.genlayer.com/api` |
| Console | **[https://groundtruth-oxunify.vercel.app](https://groundtruth-oxunify.vercel.app)** - reads without a wallet |

Every transaction behind the live evidence is listed in
[`docs/TX_HASHES.md`](docs/TX_HASHES.md), generated from
[`evidence/live-runs.json`](evidence/live-runs.json).

## What it does

1. **You register a dependency and the SLA it is held to.** The endpoint, the
   status code a healthy answer has, the content it has to contain, the
   uptime target, how many failures it takes to breach, and the rate limit.
   The policy is stored exactly as given. Changing it means registering a new
   service, and both histories stay in the ledger.

2. **Anyone can ask for a check.** The validators fetch the endpoint from
   their own nodes and compare the answer with the policy. They do not trust
   a number that was handed to them, and the derivation has to be agreed
   before it counts. If the validators do not agree, **nothing is written**.

3. **A failure gets attributed, or it does not.** The contract fetches the
   provider's incident feed and asks the model what it says. Then it checks the
   answer: the provider's own machine-readable status decides the direction of
   the verdict, a quote the validators can find in their own copy of the page
   binds it to the evidence, and the receipt has to be about the present. If
   there is no feed, or the feed cannot be read, or the model reaches a
   different conclusion from the provider's own status, or the quote turns out
   to be about another day, the failure is recorded **without blame**. An
   unattributed record never carries a quote: a quote is evidence for a
   conclusion, and there is no conclusion here.

4. **The SLA state moves.** One provider fault is a warning. The breach comes
   at the policy's confirmation threshold. Planned work is billable but is not
   a fault. A failure nobody could be blamed for, and an unreachable endpoint,
   lower the coverage figure and never count against uptime. The minimum
   number of checks counts conclusive checks only, so a run of failures that
   could not be attributed never buys a verdict.

5. **Another contract can read the result.** `get_health`,
   `get_measured_uptime_bps`, `get_coverage_bps`, `get_credit_bps` and
   `get_credit_amount_wei` are protocol-native getters, so a protocol can
   branch on a dependency's state without parsing anything.

No funds are held. The credit entitlement is a published number, and nothing
is escrowed, moved or paid out by this contract.

## Try it without a wallet

The console reads the contract over the public RPC. A wallet is only needed to
register something or to run a check.

1. Open the console. The service register lists every registered dependency
   with its state, its uptime, its coverage and its evidence.
2. Select a service. You get the policy it is measured against, the decision
   pipeline that produced its latest verdict, and the ledger.
3. Open **"Re-derive these numbers"**. The console recomputes every published
   figure from the raw ledger, in your browser, and tells you whether the
   contract's numbers match. It is a second implementation of the accounting,
   written from the contract's rules rather than from its output, so the
   arithmetic can be checked instead of trusted.

## Run it yourself

```bash
npm install                 # the SDK and the console's dependencies
npm run verify              # lint, 71 contract tests, 21 console tests, build
npm run check:live          # re-derive every published number from the public RPC
```

`npm install` at the root installs the SDK. The console has its own
dependency tree, and the scripts that need it install it on first use, so a
fresh clone needs one install command and nothing else.

The contract tests run the real contract code in direct mode: the
non-deterministic boundaries (the web fetch and the model) are mocked, the
contract logic is not.

```bash
pip install genlayer-test
python3 -m pytest tests/test_groundtruth.py -q
```

To check the deployed console itself, in a browser, against the live
contract:

```bash
pip install playwright
python3 scripts/check_live_site.py             # the console works
python3 scripts/check_live_site.py --derive    # and its re-derivation matches
```

To deploy and run the real flows against a public network:

```bash
cp .env.example .env        # put a throwaway key in GROUNDTRUTH_DEPLOYER_PRIVATE_KEY
npm run deploy -- --network studionet
npm run demo -- --network studionet
```

The demo is not mocked. The validators fetch the real public endpoints below
and the model really adjudicates the failures, and it writes
`evidence/live-runs.json`.

The model is not deterministic, so some situations are measured more than
once. `scripts/live-extra-checks.mjs --service <id> --count <n>` runs more
checks against a service that is already registered and folds them into the
same evidence file; `scripts/check-live.mjs` then re-checks every one of them
against the chain.

## The repository

| Path | What it is |
| --- | --- |
| `contracts/groundtruth.py` | The Intelligent Contract. |
| `tests/test_groundtruth.py` | 71 direct-mode tests of the contract. |
| `web/` | The console: React, Vite, TypeScript, no UI libraries. |
| `scripts/` | Deploy, demo, lint, check-live, the transaction table generator. |
| `scripts/live-extra-checks.mjs` | Runs more live checks against a registered service and folds them into the evidence. |
| `scripts/measure-timing.mjs` | Measures the transaction timings from the chain and adds the sender and the timestamps to every recorded transaction. |
| `scripts/check_live_site.py` | Opens the deployed console in a real browser and checks it against the live contract. |
| `scripts/check_submission.py` | Measures the Portal submission text against the Portal's own limits. |
| `evidence/live-runs.json` | The recorded live run: transactions, ledger, services. |
| `evidence/timings.json` | What the timings came out as, and how they were measured. |
| `docs/JUDGES.md` | Five things to look at, and what each one shows. |
| `docs/ARCHITECTURE.md` | How the contract works, in detail. |
| `docs/TX_HASHES.md` | Every transaction, generated from the evidence. |
| `docs/COST.md` | What a measurement costs and how long it takes. |
| `docs/PORTAL_SUBMISSION.md` | The text to paste into the GenLayer Portal, with every field measured. |
| `research.md` | What GenLayer actually gives you, checked against the docs and the network. |
| `benchmark.md` | What is already on the Portal, and where this fits. |
| `decision.md` | The seven candidates that were scored, and why this one won. |
| `PRD.md` | The locked specification. |

## Inspiration

The product patterns - set-once rules, a warning before a breach, hard
invariants enforced in the contract, a watch mode, labelled previews,
re-verification over public RPC, a short path to a judgement, transaction
evidence tables, and measured cost and latency - were learned from
[`Alpha-Hackathon-Grinding-Society/steward`](https://github.com/Alpha-Hackathon-Grinding-Society/steward),
read as a reference before anything was built here.

Groundtruth is an independent implementation in a different domain: a
guardian for a set of onchain rules became a measurer for the behaviour of
live dependencies. No code, naming, interface or branding was taken from it.
The console's visual direction was worked out separately, against three
unrelated references whose principles were used and whose details were not
(`mrnetwork0001/Truvian`, `Enoch208/Clasp`, `mrnetwork0001/Inktoll`); the
brief is kept in the project notes.

## What it does not claim

- It is not an uptime monitor and it does not ping on a schedule.
- It is not a status aggregator and it has no database of providers.
- It does not hold money.
- One measurement is one measurement of one endpoint at one moment.
- The model decides the verdict only where the provider publishes no
  machine-readable status.
- No provider had an active maintenance window during the live run, so the
  `PLANNED` path is covered by the test suite and not by the live evidence.
- The freshness rule (`STALE_EVIDENCE` / `EVIDENCE_NOT_CURRENT`) is covered
  by the test suite and not by the live run: in the run the model abstained on
  the provider's incident archive five times out of five, so the rule never
  had to fire.
- The validator non-corroboration path (`ATTRIBUTION_NOT_CORROBORATED`) was
  not exercised by the live run either - no record carries that code. It is
  covered by the test suite.
- The ledger cap is terminal, not graceful: once the ledger is full, no
  service can be measured again. One *service* cannot take it all, but one
  owner may register ten services and take all of it. The only cost to an
  attacker is the transaction fee.
