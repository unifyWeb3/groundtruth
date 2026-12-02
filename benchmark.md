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
