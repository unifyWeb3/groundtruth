# Benchmark: what is already on the GenLayer Portal, and where Groundtruth fits

The Portal's project category was read before anything was designed, so the
product was chosen against what exists rather than in a vacuum.

## 1. How the Portal scores a project

The contribution type for a **Project** is id `41`, slug `projects`, with a
multiplier of **20.0**. A project is scored on four sections, each 0-5:

| Section | What it asks |
| --- | --- |
| `genlayer_fit` | Is this actually a GenLayer project? Does it use the parts of GenLayer that only GenLayer has? |
| `contract_quality` | Is the Intelligent Contract sound, well specified, safe and honest? |
| `engineering` | Does it build, are there tests, is the code good, is it deployed? |
| `frontend_ux` | Is the interface useful, clear, and does it tell the truth? |

The points are `round(50 * (fit / 5) * ((2*cq + 2*eng + ux) / 25))`, plus
`2 * |extras|`, where the extras are a live deployment, a demo video and a
public post. With the 20x multiplier, a project that scores 50/50 before
extras and has all three extras is worth 4,000 points.

There are four automatic rejection gates, and they are the real constraints on
what counts as a project:

| Gate | What it means |
| --- | --- |
| `no_real_genlayer_contract` | There has to be a real Intelligent Contract. A front end and a mocked backend is not a project. |
| `branding_only` | A name, a logo and a pitch is not a project. |
| `repo_does_not_build` | The repository has to build. |
| `empty_fork_or_boilerplate` | A fork with a changed README is not a project. |

The required evidence is a **GitHub Repository URL**.

Form limits discovered from the submission page and its schema: title up to
200 characters, notes up to 1,000; in the Explorer block the project name up
to 120, the "try it" text up to 1,000, the expected result up to 180, the
verification outcome up to 500, the demo video URL up to 500, and each step
title up to 120 with a description up to 1,000. Deployment URLs must be
`https` on a supported explorer host and point at `/address/0x…`.

## 2. What is on the Explorer today

223 projects were listed from the public Project Explorer. The tag
distribution shows where the field is crowded:

| Tag | Projects |
| --- | --- |
| Evidence Assessment | 51 |
| Escrow Claims | 28 |
| Verifiable Inference | 25 |
| Source Verification | 25 |
| Claim Attestation | 11 |
| AI Policy Enforcement | 11 |

Read together: **evidence assessment and source verification together account
for more than a third of the field.** Every project that wants to be an
oracle of some kind has to explain what makes its evidence different, because
"we checked something and the model agreed" is the default, not the
differentiator.

## 3. The accepted and high-scoring projects that were read

| Project | What it does | What Groundtruth took from it |
| --- | --- | --- |
| **ChangeProof** | Proves that a change to a codebase matches a claimed description, with a verifiable diff and a signed judgement. | That a claim about *software* needs a mechanical check, not a model opinion. Groundtruth's equivalent is that a claim about *a service* needs the status code and the body, checked mechanically. |
| **PageWatch** | Watches a web page for changes and attests what changed. | The shape of "watch a thing over time and keep the receipts", which is exactly the ledger. |
| **ZoneSwitch** | Decides which zone a request belongs to, with an appeal path. | The separation of a decision from the process that reviews it: the attribution protocol has a fixed set of reasons and a fixed verdict enum. |
| **Field Index** | Indexes a field of data and proves its contents. | The idea of a *coverage* figure next to a *correctness* figure: a measurement you cannot make is different from a measurement that failed. |
| **RainSettle** | Settles a claim from a weather oracle. | That a settlement needs an entitlement another contract can read, not just a number on a screen. Groundtruth publishes `get_credit_bps` and `get_credit_amount_wei` for exactly this reason. |
| **PadiGuard** | Guards a position against a condition. | The warning-before-breach state machine. |
| **Farshore** | Verifies claims across a distance. | The distributed part: Groundtruth's validators each fetch the endpoint themselves. |
| **License Fence** | Checks that a licence permits a use. | The value of stating the exact condition being checked, up front, in a policy the reader can inspect. |
| **GrantGuard** | Guards a grant against a condition. | Set-once rules and the owner of a registered service. |
| **Sentinel** | Watches for conditions and reports. | The decision pipeline: a reader can see which step stopped the measurement. |
| **PermissionCourt** | Judges whether an action is permitted. | That the verdict has to be one of a fixed set, and that "we cannot tell" is a real answer. |

## 4. The gap Groundtruth takes

The crowded lane is **evidence about data**: an index says a field contains
what it should, a change proof says a diff is what it should, a source
verification says a document says what it should. All of them take a piece of
data and check a property of it.

What none of them do is check **the behaviour of a live dependency over time,
in a way a protocol can branch on**. That is the gap:

- The subject is not a document or a field but an **endpoint that answers**.
- The claim is not "this content is correct" but "**this dependency behaved
  as it promised, at this moment, for the third time**".
- The output is not a verdict but a **history with a coverage figure**, a
  **warning before a breach**, and a **service credit another contract can
  read**.
- The hard part is not checking a property but **attributing a failure**:
  was this the provider's fault, or work they announced in advance? That
  question needs a model reading a status page, and the model needs to be
  constrained by facts and bound by a quote.

That last point is the one that is hard to copy. It is also the one that
makes Groundtruth a genuine GenLayer project rather than a chain with an API
in front of it: the trust problem is a *reading* problem, and the solution
uses the parts of GenLayer that exist for reading problems.

## 4a. A correction: the SLA-credit lane is occupied

An earlier version of this document said the SLA lane was open. It was not,
and a second pass over the live Explorer API found five projects that say
otherwise. They are listed here because the honest position is more useful
than a flattering one: Groundtruth has to be distinguishable from these, not
merely different from the projects a first pass happens to surface.

| Project | What it does | Where Groundtruth differs |
| --- | --- | --- |
| **SLA Uptime Credit Console** | Registers a vendor status page, an uptime target and a billing interval; validators agree on the period the report covers and its downtime; deterministic code maps the shortfall to a frozen 10/25/50% monthly-fee credit. Mismatched coverage, unreadable pages and contradictory reports route to **human review**. | Groundtruth is **point-in-time, per check**, not interval-based, and it has **no human-review path**. It measures what the endpoint actually did (status code and content, against a declared `expected_status`), not only what the status report declares. Ambiguity does not become a review queue; it becomes a recorded failure **without blame**. |
| **SLA Court** | Turns an SLA into a **funded credit pool**. A customer files a claim for an incident window; validators reduce the status page to a canonical record (verdict, overlap, minutes, severity); a challenge window and one appeal; then the pool pays out. | SLA Court is escrow and dispute adjudication. Groundtruth **holds no funds, pools nothing, has no appeal window and no provider onboarding**. It is a published measurement and an entitlement number. |
| **UptimeProof** | Locks the fee in a **per-plan escrow**; the provider accepts and posts a bond; settlement pays 0/25/50/100% back. | Same difference: escrow and a two-party acceptance flow. Groundtruth is permissionless and one-sided. |
| **SLAWatch** | Two stages: strict consensus on a Statuspage v2 JSON feed and its SHA-256 digest, then `prompt_non_comparative` judging of **plain-English SLA clause text** to `BREACH_CONFIRMED` / `NO_BREACH` / `REVIEW_NEEDED`. Unreachable APIs fail closed to `REVIEW_NEEDED` with 0 bps. | This is the closest technically, and the difference is exactly the one the live run forced. SLAWatch **fails closed**: an unreadable feed or an ambiguous page means no measurement. Groundtruth **fails open on blame but closed on credit**: the failure is recorded without blame, it counts against **coverage**, and the credit is withheld because coverage is short. The measurement survives; the money does not move. SLAWatch judges the *clause*; Groundtruth judges the *provider's own structured status* and binds the verdict to a quote the validators find in their own copy. |
| **Uptime** (genlayer-foundation) | No public description on the Explorer. | — |

What this changes: Groundtruth is **not** the first project to put SLA credit
on GenLayer. What it is, and what the live evidence shows, is the project
that keeps the **measurement** when the **blame** cannot be proved, and that
publishes a **coverage figure** next to the uptime figure so a reader can
tell "the provider was down" apart from "we could not find out".

The differentiation that survives is a set of concrete mechanics rather than a
promise:

1. **It measures the endpoint, not only the report.** `expected_status` means
   a promised 404 is `UP`, and a content assertion means a 200 with the wrong
   body is `DOWN`. The competitors measure what the provider says about its
   downtime over a period.
2. **The attribution is bound to a quote.** The leader has to cite a piece of
   the feed; the validators look for it in their own copy; a quote that is not
   there is not published.
3. **The provider's machine-readable status decides the direction.** The model
   supplies wording, not the verdict. A model that disagrees with the
   provider's own status gets neither side's claim published.
4. **Coverage is published.** It is the number that says how conclusive the
   measurements were, and it is what keeps the credit from being paid on a
   thin record.
5. **No money moves.** No escrow, no pool, no bond, no appeal window.
6. **The numbers are re-derived in the reader's browser** and the console says
   whether they match the contract's.
7. **The rate limit is proven live** - three concurrent transactions from
   three accounts, exactly one accepted and two refused - because a check
   costs the dependency a request from every validator.

## 5. What Groundtruth is not competing with

- It is not an uptime monitor. It does not ping on a schedule and page anyone.
- It is not a status aggregator. It does not have a database of providers.
- It is not a general-purpose oracle. It does not answer arbitrary questions
  about the world.
- It does not hold money. The credit entitlement is a published number, and
  no funds are escrowed, moved or paid out by this contract.

## 6. How the design was scored before it was built

Seven candidate products were generated and scored against six criteria:
GenLayer centrality, the size of the trust problem, whether it needs live
data, overlap with the existing field, whether it is buildable in three
weeks, and whether the user path is clear. The full table is in
`decision.md`. Groundtruth won because it is the only candidate whose hard
part is a reading problem, and because every other candidate was a subset of
it.

The rejected candidates were not discarded; they were folded in. "Incident
Court" became the attribution protocol. "Dependency Drift Radar" became the
coverage-aware history. "Contract Guard" became the warning-before-breach
state machine. "Evidence Time Machine" became the append-only ledger.

## 7. A second correction, after the build

The product did not change; three of its mechanisms did, each because the live
network showed the first design was wrong in a way the tests could not show.
They are recorded in `decision.md` §5a and in `PRD.md` §3:

1. `expected_status` became a policy field, because "not 2xx" would have
   called every honest API that answers 404 broken.
2. The attribution became two layers, because the live model read the status
   page differently from the provider's own machine-readable status and the
   validators disagreed - the transaction ended undetermined and nothing was
   recorded.
3. An unverifiable attribution stopped discarding the measurement, because a
   verified HTTP 503 was lost when no blame could be proven.

The second and third are also the two points where Groundtruth differs from
the SLA-credit projects in §4a. The design was changed by evidence, and the
difference is the evidence.
