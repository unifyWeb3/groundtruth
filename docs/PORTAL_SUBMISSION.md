# Portal submission - Groundtruth

Everything a steward needs to fill in the form, with the character counts
checked against the limits in the Portal's own schema.

The limits were read out of the Portal's form bundle and its live
configuration, not guessed:

| Field | Limit | Source |
| --- | --- | --- |
| Contribution title | 200 | the submission form's `maxlength` |
| Contribution notes | 1,000 | the submission form's `maxlength` |
| Explorer project name | 120 | the project application's `maxlength` |
| `try_it` | 1,000 | `Z5 = {expected_result: 180, try_it: 1e3, verification_outcome: 500}` |
| `expected_result` | 180 | the same constant |
| `verification_outcome` | 500 | the same constant |
| `demo_video_url` | 500 | `V5`: "The demo URL must be 500 characters or fewer" |
| Instruction step title | 120 | the step form's `maxlength` |
| Instruction step description | 1,000 | the step form's `maxlength` |

The contribution type is **Projects**, id `41`, slug `projects`, multiplier
**20.0**, `rubric_extra_points` **2**, `max_points` **200**. The required
evidence type is **GitHub Repository**.

---

## 1. The contribution (type 41)

### Title

```
Groundtruth - a GenLayer Intelligent Contract that measures whether the services a protocol depends on behave as claimed, with receipts
```

### Notes

```
Groundtruth measures whether a protocol's dependencies behave as claimed, and attributes a failure to the provider or to announced work.

The hard part is reading, and the model is not trusted with it. Three layers, all validator-checked: the provider's machine-readable status decides the verdict's direction, the model supplies only wording; the leader must quote the feed, and validators find it in their own copy; and the receipt has to be about the present. A quote that is not there is not published; a receipt from another day is refused. A failure to prove blame never discards the measurement - it counts against coverage, not uptime.

Built: an Intelligent Contract (distributed measurement, three-layer attribution, warning-before-breach, coverage-aware SLA accounting, protocol-native getters) + a console that reads it over the public RPC with no wallet, re-deriving its arithmetic.

Live on Studionet (61999): 30 transactions, 18 records, 10 services; 71 contract and 21 console tests.
```

### Evidence URLs

| Type | URL | Why it qualifies |
| --- | --- | --- |
| **GitHub Repository** (required) | `https://github.com/unifyWeb3/groundtruth` | matches `^https?://github\.com/[^/]+/[^/]+/?$` |
| GenLayer Explorer Contract | `https://explorer-studio.genlayer.com/address/0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488` | matches the explorer pattern; `studio` has `allowed_for_new: true` and `deployment_check_enabled: true` |
| GenLayer Studio Contract | `https://studio.genlayer.com/?import-contract=0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488` | matches `import-contract=0x[0-9a-fA-F]{40}` |
| Other | `https://groundtruth-oxunify.vercel.app` | the deployed console |
| X Post | *after the launch post is published* | matches `x.com/[^/]+/status/\d+` |

---

## 2. The Explorer application (the public project page)

### Project name

```
Groundtruth - service truth with receipts
```

### Primary tag and tags

- Primary tag: **Developer Tools**
- Tags: **Failure Diagnosis**, **Contract Monitoring**

The same primary tag as ChangeProof and ZoneSwitch, and the two tags that
describe what this actually does: diagnose a failure, monitor a dependency
over time. "Evidence Assessment" was avoided on purpose - it is the single
most crowded tag in the field (51 projects) and it would hide the real
distinction.

### How to try it (`try_it`)

```
Open the console at https://groundtruth-oxunify.vercel.app. No wallet is needed to read: it talks to the public GenLayer RPC at https://studio.genlayer.com/api and renders the contract's service register.

The register lists ten live dependencies, each with its state, uptime, coverage and check count. Open any service to see the policy it is measured against (expected status, content assertion, uptime target, confirmation threshold, rate limit), the decision pipeline behind its latest verdict, and the ledger of every check with its timestamp, reason and evidence.

Then open "Re-derive these numbers". The console recomputes every published figure from the raw ledger, in your browser, with the same rules the contract uses, and says whether the two agree - so the arithmetic can be checked instead of trusted.

To write, connect an EIP-1193 wallet and switch it to GenLayer Studionet (61999). A check takes about 45-65 seconds: the validators fetch the endpoint themselves and must agree.
```

### Expected result (`expected_result`)

```
Ten live dependencies with their measured state, the decision pipeline and ledger behind each verdict, and a browser-side re-derivation that matches the contract's numbers.
```

### Verification outcome (`verification_outcome`)

```
Verified on Studionet (61999), contract 0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488: 30 transactions, 18 records, 10 services. Records 5-6 and 9-10: Postman Echo 503 -> DOWN / PROVIDER_FAULT, quote "All Systems Operational", warning, breach, credit 3000 bps. Records 7, 8, 11, 13, 15-18: no feed, broken feed, archive, changing feed -> no blame, no receipt. Record 12: unreachable -> UNVERIFIABLE. Rate limit: 3 transactions, 3 accounts, 1 accepted, 2 refused. Freshness, PLANNED: test-only.
```

### Instructions (the steps)

**Step 1 title**

```
Open the console - no wallet needed
```

**Step 1 description**

```
Open https://groundtruth-oxunify.vercel.app. The service register loads from the live contract over the public RPC and lists ten registered dependencies with their state, measured uptime, coverage and check count. Read it without connecting anything.
```

**Step 2 title**

```
Open one service and read how its verdict was reached
```

**Step 2 description**

```
Open "Postman Echo (status API)". You get the policy it is measured against, the decision pipeline for its latest check - fetch, derive, validators agree, attribute, account - the reason code, the quote that was checked in the validators' own copy of the status feed, and the ledger of every check it has ever had.
```

**Step 3 title**

```
Re-derive the published numbers yourself
```

**Step 3 description**

```
Open the "Re-derive these numbers" tab. The console recomputes the uptime, the coverage, the credit, the service state and the failure streak from the raw ledger, in your browser, and shows the contract's figure next to its own with a verdict on whether they match. Then run `npm run check:live` in the repository: it does the same re-derivation from the public RPC with no wallet and exits non-zero if anything disagrees.
```

### Deployments

```
https://explorer-studio.genlayer.com/address/0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488
```

### Links

| | |
| --- | --- |
| Website | `https://groundtruth-oxunify.vercel.app` |
| GitHub | `https://github.com/unifyWeb3/groundtruth` |
| X | *after the launch post is published* |

### Demo video URL

```
https://x.com/<handle>/status/<id>
```

Leave this empty until the launch post below is published, then paste its
URL here. The Portal accepts a YouTube video or an X post; it validates that
the URL is HTTPS, is under 500 characters, and is a real post or video. The
field is optional for a normal Project application and required only for the
Agent Tank hackathon flow, so submitting without it is valid - but the demo
video is one of the three extra rubric points, so it is worth 2 points.

---

## 3. The X launch post

Plain text, no markdown. Post it, then put its URL in `demo_video_url` and
in the links above.

```
Groundtruth is live on GenLayer.

An Intelligent Contract that measures whether the services your protocol depends on actually behave as their owners claim - and when they do not, decides whether the provider's own status fields announce an incident, or announce work they did in advance.

The model does not get to blame anyone. The provider's own status decides the verdict; a quote the validators find in their own copy of the page binds it to the evidence; and the receipt has to be about the present. If blame cannot be proven, the failure is still recorded - with no blame - and counts against coverage, not against uptime.

Contract: 0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488 (Studionet)
Console: https://groundtruth-oxunify.vercel.app
Code: https://github.com/unifyWeb3/groundtruth
```

A shorter alternative, if the post needs to fit a tighter format:

```
Groundtruth: a GenLayer Intelligent Contract that measures whether the services your protocol depends on behave as claimed.

The model never decides a blame. The provider's status does; a quote the validators check in their own copy of the page binds it to the evidence; and a receipt from another day is refused.

0x41A6b809028d6606df2E2a5CD6e4E4D2f3A55488 on Studionet
https://groundtruth-oxunify.vercel.app
https://github.com/unifyWeb3/groundtruth
```

---

## 4. The three extra rubric points

The rubric adds 2 points for each of: a live deployment, a demo video, and a
public post. Two of the three are in hand now:

| Extra | Status |
| --- | --- |
| Live deployment | **Done.** The explorer URL above, `deployment_check_enabled: true` on the `studio` network. |
| Public post | **Ready.** The launch draft above; it needs publishing. |
| Demo video | **Ready.** The same X post serves as the demo URL, or a short screen recording of the console can be uploaded to YouTube. |
