# Product decision — Groundtruth

Date: 2026-11-30. Author: build agent (no user input required; decisions recorded here per the build brief).

## 1. Framing constraints applied

Every candidate had to satisfy all of these before it could be scored:

1. **GenLayer is load-bearing.** Remove GenLayer and the product must stop working, not merely get slower. Concretely: validators must judge real-world evidence fetched from live sources, and the result must be an onchain fact.
2. **Protocol-native and infrastructure-focused.** The output is meant to be consumed by other contracts and by engineering teams, not to be a consumer novelty.
3. **No escrow framing, no arbitration framing.** No pooled user funds, no dispute panels, no "judge the judge" marketplace.
4. **Live or authoritative data** whenever the outcome depends on a real-world fact.
5. **A frontend that really talks to the contract**, including the full transaction lifecycle.
6. **Buildable to production quality in roughly three weeks** by one engineer (me), with a real deployment and a judge-reproducible evidence trail.
7. **Meaningfully different** from the 223 public projects in the GenLayer Project Explorer (see `benchmark.md`).

## 2. Candidate list and scores

Scores are 1 (poor) to 5 (excellent). Weights reflect the portal rubric, which rewards a
real trust problem, GenLayer centrality, live data, engineering depth and a real frontend.

| # | Candidate | GenLayer centrality (w=20) | Real trust problem (w=15) | Live/authoritative data (w=15) | Low overlap (w=15) | 3-week buildability (w=15) | Credible path to users (w=20) | Weighted total |
|---|---|---|---|---|---|---|---|---|
| 1 | **Groundtruth** — distributed verification of the services a protocol depends on (uptime, conformance, incident attribution, SLA credit entitlement) | 5 | 4 | 5 | 4 | 4 | 4 | **4.25** |
| 2 | **Contract Guard** — declared safety invariants of a deployed contract checked against live behaviour | 5 | 4 | 4 | 5 | 2 | 3 | 3.80 |
| 3 | **Incident Court** — classify a provider incident as covered/excluded against an SLA | 4 | 3 | 5 | 3 | 5 | 3 | 3.80 |
| 4 | **Dependency Drift Radar** — detect configuration drift between two deployments of the same protocol | 3 | 3 | 4 | 4 | 4 | 2 | 3.35 |
| 5 | **Evidence Time Machine** — re-verify old attestations against today's live pages | 3 | 2 | 4 | 2 | 4 | 2 | 2.95 |
| 6 | **Agent Mandate Gate** — check an AI agent's actions against its owner's mandate | 4 | 3 | 2 | 1 | 3 | 3 | 2.80 |
| 7 | **SBOM / License Attestation** — dependency-level licence and vulnerability attestation | 4 | 3 | 4 | 1 | 3 | 3 | 3.05 |

**Chosen: #1 Groundtruth.**

## 3. Why #1 wins

* **The trust problem is concrete and recurring.** Every web3 protocol depends on infrastructure it does not control (RPC endpoints, indexers, price oracles, sequencer APIs, bridges). When one of them degrades, the honest answer ("was the provider actually down, or were we?") decides whether a protocol pauses deposits, pays a service credit, or files an incident. Today that answer comes from a self-reported status page or a single monitoring vendor's private dashboard, both of which the party being judged controls.
* **GenLayer is genuinely central.** Groundtruth's verdict is produced by validators independently fetching the live endpoint (and, on failure, the provider's incident page) and agreeing on a *derived* status — plus an LLM classification of whether the published incident covers the failing check. That is exactly the operation a deterministic contract cannot perform and a single monitor cannot be trusted to perform.
* **Live data all the way down.** The check reads the real endpoint at check time. The attribution reads the provider's real incident publication. The history is a chain of real observations with real timestamps.
* **It is protocol-native.** The contract publishes machine-readable state (`service_state`, `last_check`, `credit_due`, `coverage`) so another contract can gate on it. No money moves in this contract: the credit is an *entitlement record*, not an escrow.
* **Differentiated.** The closest Explorer projects check *page content* (`ChangeProof`, `PageWatch`, `Palimpsest`), check *DNS* (`ZoneSwitch`), verify *weather forecasts* (`Field Index`), or settle *parametric weather claims* (`RainSettle`, `PadiGuard`). None of them run a distributed probe over a service dependency, keep a coverage-aware measurement history, attribute a failure to a published incident, and publish an SLA credit that other contracts can read. Candidate #3 (Incident Court) is the nearest neighbour, but on its own it is a one-shot verdict with no measurement history, no coverage rule and no consumable service state — it is folded into Groundtruth as one stage rather than shipped alone.
* **Buildable.** One contract, one web app, one verification script. The risky parts (deploy, web fetch, LLM, equivalence principle, transaction lifecycle on hosted Studio) were all proven live before the decision was locked — see `research.md` §7.

## 4. Why the others were rejected

* **#2 Contract Guard** — attractive and novel, but "does this contract really enforce what it claims?" needs reliable source retrieval *and* deep Solidity semantic judgement inside a consensus round. Consensus on that judgement is fragile, and a wrong `PASS` is far more damaging than a missing one. Kept as a future extension: Groundtruth's *check kinds* can later include a "declared invariant" kind that reuses the same evidence pipeline.
* **#3 Incident Court** — good core, but as a standalone product it is a single verdict with no time dimension and nothing for other contracts to read. Shipped as stage 2 of Groundtruth instead, where it has a measurement history to be attributed against.
* **#4 Dependency Drift Radar** — interesting, but the evidence is static configuration (two deployments' addresses), so there is little genuine non-determinism; GenLayer is not load-bearing. Weak path to users outside large protocol teams.
* **#5 Evidence Time Machine** — mostly re-checks ChangeProof/PageWatch territory (explicit overlap), and the "old claim vs today's page" framing has a thin trust story once the original attestation already exists.
* **#6 Agent Mandate Gate** — directly overlaps `Sentinel`, `PermissionCourt`, `IntentMandateGuard`, `BreakTheGuard` in the Explorer; also drifts toward escrow/arbitration framing, which the brief excludes.
* **#7 SBOM / License Attestation** — directly overlaps `License Fence`, `GrantGuard`, `OpenWash`, `Dataset Intake`; the licence-classification judgement is also the most consensus-fragile kind of LLM work (long prose, subjective edges).

## 5. What "Groundtruth" is (one paragraph)

Groundtruth is a GenLayer Intelligent Contract that measures whether the *services a protocol
depends on* are actually behaving as their owner claims. Anyone can poke a registered service;
independent validators fetch the service's live endpoint themselves and agree on a derived
status (`UP` / `DOWN` / `UNVERIFIABLE`). When a check fails, the contract fetches the provider's
published incident feed and decides whether the failure is `PROVIDER_FAULT`, `PLANNED` or
`UNVERIFIABLE`. The decision is made in two layers: the provider's own machine-readable status
decides the *direction*, and a quote the validators find in their own copy of the page binds it to
the evidence; a failure to prove blame is recorded without blame rather than discarded. The
contract keeps a coverage-aware measurement history, warns before it condemns (a failing check
first raises a warning and only becomes a breach after confirmation), computes the SLA service-credit
entitlement in plain code, and publishes all of it as state other contracts can read. No funds are
held by the contract and nothing is arbitrated; the contract is a *published measurement with
receipts*.

## 5a. Decisions taken during the build

The product did not change; three of its mechanisms did, each because the live network showed that
the first design was wrong in a way the tests could not show.

1. **`expected_status` became a policy field.** The first design treated "not 2xx" as a failure,
   which would have called every honest API that answers 404 broken. The status a healthy answer has
   is now declared per service, so a promised 404 is `UP`.
2. **The attribution became two layers.** The first design let the model decide the verdict outright.
   On the live network the model read the status page differently from the provider's own
   machine-readable status, the validators disagreed, and the transaction ended undetermined with
   nothing recorded. Now the provider's status decides the direction and the model's output is
   bound to a quote the validators check.
3. **An unverifiable attribution no longer discards the measurement.** The second version threw the
   measurement away with the attribution: a verified HTTP 503 was lost because no blame could be
   proven. Now the failure is recorded without blame and counts against coverage.

Two smaller decisions: an owner may register several services (a protocol team depends on several
services; the per-owner cap of 10 stops one address from filling the registry), and feeds are
canonicalised to visible text before the model sees them, because the evidence often sits far
outside a raw slice of the markup.

## 6. Naming and positioning decisions

* **Name:** Groundtruth (contract class `Groundtruth`, app "Groundtruth Console"). Chosen because
  the product's whole claim is *observed reality versus claimed reality*; no Explorer project uses
  the name or the framing.
* **Tagline:** "Verifiable service truth for the dependencies your protocol runs on."
* **Positioning:** infrastructure, not consumer. The output is a state other contracts and other
  engineering teams consume.

## 7. Risks accepted, and how they are handled

| Risk | Handling |
|---|---|
| Live endpoints are flaky → false DOWN verdicts | A check whose fetch fails for every validator is `UNVERIFIABLE`, never `DOWN`; `UNVERIFIABLE` never counts as a pass and never counts against the provider's SLA. |
| Validators disagree on the measurement | The transaction ends undetermined and **nothing is written**: no partial state, no false pass. |
| Validators disagree on the attribution | The transaction ends undetermined and no blame is published. The measurement is lost with it, which is the one remaining sharp edge; see the risk below. |
| The model cannot cite a conclusion | The verdict is dropped to unattributed and the **measurement is kept**. It counts against coverage, not against the provider's uptime. This was learned from a live run that lost a verified HTTP 503 measurement. |
| The model contradicts the provider's own machine-readable status | The contradiction is recorded as `CONTRADICTED_BY_PROVIDER_STATUS` with no blame. Neither side's claim is published. |
| A leader asserts a quote that is not in the page | The leader checks the quote in its own copy first and the validators check it in theirs. A quote that is not really there is rejected, and the outcome degrades to unattributed rather than being published. |
| A quote differs in punctuation or case between two copies of the page | Matching is done on canonicalised text: lowercased, punctuation stripped, whitespace collapsed. |
| Prompt injection in a fetched incident page | Fetched text is treated as untrusted data, fenced inside the prompt with explicit delimiters, and the contract only accepts a fixed enum verdict plus a fixed reason code — never free-form instructions. |
| Nobody pokes the contract (no cron on GenLayer) | The service exposes a permissionless `run_check` with a rate limit; the docs and the app make poking a one-click action, and the coverage rule means that a window without enough checks is reported as `INSUFFICIENT_EVIDENCE` rather than as a pass. |
| The provider changes its API shape | Assertions are declared per service with explicit kinds; a shape change turns into `DOWN`/`UNVERIFIABLE` checks, which is visible rather than silently absorbed. |
