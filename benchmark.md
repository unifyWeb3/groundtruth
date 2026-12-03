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
public post. The contribution type carries a multiplier of **20.0** and a
`max_points` of **200**: that is the category's ceiling, 200 x 20 = **4,000
points** at the top and 20 at the bottom. The base expression above is what
the Portal's bundle records for the section scores - 50 raw points for a
perfect score, 56 with all three extras - and the ceiling is a separate cap in
the same configuration, so this document does not derive one from the other.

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
   provider's own status gets neither side's claim published: the failure is
   recorded without blame.
4. **Coverage is published.** It is the number that says how conclusive the
   measurements were, and it is what keeps the credit from being paid on a
   thin record.
5. **No money moves.** No escrow, no pool, no bond, no appeal window.
6. **The numbers are re-derived in the reader's browser** and the console says
   whether they match the contract's.
7. **The rate limit is proven live** - three concurrent transactions from
   three accounts, exactly one accepted and two refused - because a check
   costs the dependency a request from every validator.
8. **No evidence, no blame.** A failure with no incident feed, with a feed
   that cannot be read, or with a feed the model reads differently from the
   provider's own fields is recorded **without** a receipt and is never
   counted against the provider's uptime. It counts against coverage.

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

The product did not change; the first three of its mechanisms did, each
because the live network showed the first design was wrong in a way the
tests could not show. Three further corrections followed, one per live run
(§8, §9 and §10). The full list is recorded in `decision.md` §5a and in
`PRD.md` §3:

1. `expected_status` became a policy field, because "not 2xx" would have
   called every honest API that answers 404 broken.
2. The attribution became layered, because the live model read the status
   page differently from the provider's own machine-readable status and the
   validators disagreed - the transaction ended undetermined and nothing was
   recorded.
3. An unverifiable attribution stopped discarding the measurement, because a
   verified HTTP 503 was lost when no blame could be proven.

The second and third are also the two points where Groundtruth differs from
the SLA-credit projects in §4a. The design was changed by evidence, and the
difference is the evidence.

## 8. A third correction, after the second live run

The second live run showed the remaining hole: the contract still blamed a
provider when there was **no evidence at all**. A failing endpoint with no
incident feed produced `PROVIDER_FAULT`, and a feed that answered with an
error was read as if it were a document. Both are wrong. "The provider is at
fault" is a claim about the provider, and without a feed there is nothing to
support it.

The rule is now **no evidence, no blame**, and it is decided before the model
is asked anything:

| Case | Verdict | Reason code |
| --- | --- | --- |
| No feed configured | `UNVERIFIABLE` | `NO_STATUS_FEED` |
| The feed cannot be fetched | `UNVERIFIABLE` | `STATUS_FEED_UNAVAILABLE` |
| The feed answers with an error | `UNVERIFIABLE` | `STATUS_FEED_HTTP_<code>` |
| The feed is empty | `UNVERIFIABLE` | `STATUS_FEED_EMPTY` |
| The model reads a structured feed differently from the provider's own fields | `UNVERIFIABLE` | `CONTRADICTED_BY_PROVIDER_STATUS` |
| The feed carries an instruction instead of an announcement | `UNVERIFIABLE` | `FEED_CONTAINS_INSTRUCTIONS` |

An unattributed record never carries a quote: a quote is evidence for a
conclusion, and there is no conclusion here. The failure is still in the
ledger, it still lowers the coverage figure, and it still never counts
against the provider's uptime.

This is the same difference from §4a, one level deeper: SLAWatch fails closed
and loses the measurement; Groundtruth fails closed on **blame** and keeps the
measurement. A reader can tell "the provider was down" apart from "we could
not find out", and neither is dressed up as the other.

## 9. A correction after the third live run

The third live run produced a verdict the design did not want:
`CONTRADICTED_BY_PROVIDER_STATUS`, and the blame withheld. The cause was a
bug the tests could not see. A status feed is tens of kilobytes, and the
fields that decide the case sit at the end of it - in Postman's
`summary.json` the status line is at character 14,344 of 14,370 - while the
contract handed the model the first 12,000 characters of the page. The model
was asked to judge a document whose status it had never been shown.

So the contract now hands the model the fields that decide the case, in the
document's own shape: the overall status, the open incidents, the open
maintenance windows, the components that are not operational. On a long
unstructured page the sentences that look like a status statement are put in
front of the excerpt. This is presentation only - the verdict still has to
stand on a quote that is really in the page, and the validators check the
quote in their own copy of the whole page.

Against the field, this is the same discipline as the other corrections:
what the model is shown is a presentation choice, and everything it says is
still checked by things that are not the model.

## 10. A correction after the fourth live run

The fourth live run found the subtlest hole of all, and the one that is worth
naming in a benchmark rather than a footnote. The model was pointed at the
provider's incident *archive* and quoted a real sentence out of it - a
database incident from three months earlier - and the contract published it as
the explanation for a failure that was happening now.

Every check the contract had passed. The quote was really in the feed, the
validators really found it in their own copy, and the verdict was still
about another day. A quote proves that a sentence exists; it does not by
itself prove that the sentence is about now.

So the contract now dates the receipt it accepts. It reads the dates out of
the feed, finds the one belonging to the entry the quote comes from, and
refuses a verdict whose receipt is older than a week. A date in the future is
refused as well, because a plan does not explain a failure that is happening
now - the same rule the structured path applies to a maintenance window that
is only scheduled for later.

The rule refutes staleness rather than proving currency. A feed that dates
nothing - a rendered status page whose current banner carries no timestamp -
gives the contract no ground to refuse it on, and a quote out of it still
stands. That is the honest limit of the mechanism: it catches evidence that
is demonstrably about another day, and it does not claim to catch evidence
about no day in particular.

The rule applies to the unstructured path only. On the structured path the
provider's own machine-readable status *is* the current claim - "there is an
open incident" is the provider saying it is happening now - and dating that
entry would refuse a long-running incident that really is still open.

Against the field, this is the third layer of the same idea:

| Layer | What it refuses | Who decides |
| --- | --- | --- |
| The provider's own status | A model that contradicts the provider's machine-readable fields | The provider |
| The quote | A leader that asserts evidence it does not have | The validators, in their own copy |
| The date | Evidence about another day | The feed's own timestamps |

None of the three is the model. That is the point of the product: the model
reads the page, and three checks that are not the model decide whether what
it said may be published.

What the live evidence shows, and what it does not, is worth being exact
about. The final run measured the provider's incident archive five times.
Every one of those five failures was recorded without blame and without a
receipt - the model read the archive, saw that none of it was about the
present, and abstained. The freshness rule was the backstop that did not have
to fire. So the *behaviour* is proven live and the *rule* is proven by the
test suite, three of whose cases fail when the rule is taken out again. Both
halves are stated, because a project that claims a rule is live-proved when
it is not has already lost the thing it was selling.
