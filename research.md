# Research: what GenLayer actually gives you, and what it does not

This is the reading that went into the design. Everything here was checked
against the official documentation and against the running network, not
recalled.

Sources read:

- <https://docs.genlayer.com/> — the official documentation set (17 pages,
  mirrored under `research/docs/` in the local notes directory).
- <https://github.com/yeagerai/genlayer-js> — the JavaScript SDK (`genlayer-js`
  2.2.0, the version pinned in `package.json`).
- <https://github.com/yeagerai/genlayer-python> and the `genlayer` Python
  standard library shipped with the GenVM runner.
- The GenLayer Studio network itself: `https://studio.genlayer.com/api`.
- The reference repository `Alpha-Hackathon-Grinding-Society/steward`, read in
  full for the product patterns it demonstrates (see `benchmark.md`).

## 1. What an Intelligent Contract is

An Intelligent Contract is a contract written in Python that runs inside the
GenVM. Three things make it different from an EVM contract:

1. **It can reach the outside world.** `gl.nondet.web.request(url)` performs
   an HTTP request from inside the contract. The result is not deterministic,
   so it has to be agreed upon.
2. **It can ask a model.** `gl.nondet.exec_prompt(prompt)` sends a prompt to
   the network's model and returns the answer. Also non-deterministic.
3. **The non-determinism is resolved by consensus.** `gl.vm.run_nondet(
   leader_fn, validator_fn)` runs a leader function and then a validator
   function on every validator. The validator returns a boolean: `True` means
   the validators accept the leader's result. If they do not accept it, the
   **transaction ends undetermined and nothing is written**.

That third point is the single most important fact for a design. It was
learned the hard way: an early version of Groundtruth's failure attribution
ended a live transaction undetermined and the measurement was lost with it.
The protocol now separates the two claims so that a disagreement about
*attribution* cannot destroy a *measurement* everybody agreed on.

## 2. The agreement primitives

| Primitive | What it does | Where Groundtruth uses it |
| --- | --- | --- |
| `gl.eq_principle.strict_eq(fn)` | Runs `fn` on the leader and on every validator; all must produce the same value, or the transaction ends undetermined. | Deriving the status of a service from its HTTP response. |
| `gl.vm.run_nondet(leader_fn, validator_fn)` | Runs the leader, then asks each validator a yes/no question about the leader's result. | Attributing a failure: the validators check the leader's quote against their own copy of the status feed. |
| `gl.vm.Return(calldata)` | The value a leader function hands to the validators. | The attribution verdict, the quote and the incident reference. |
| `gl.message.sender_address` | The caller of the transaction. | Ownership of a registered service. |
| `gl.vm.UserError("...")` | A revert with a message. | Input validation: a bad policy, a rate limit, an unknown service. |

A note on `run_nondet`: the validator function may not produce a different
answer than the leader. It can only say yes or no. Any "degradation" has to
be built into the leader function itself, because the leader's return value is
what gets published.

## 3. Storage

The standard library ships `gl.storage.TreeMap` and `gl.storage.DynArray`.

`TreeMap.__getitem__` raises `KeyError` for a slot that was never written, so
every read in Groundtruth goes through a `_read(mapping, key, default)`
helper that returns the default instead of raising. Reading a counter that
was never written is a normal thing to do, not an error.

`DynArray` is the append-only ledger: `self.checks.append(...)`.

Every counter a service has is written explicitly at registration time, so a
read never depends on a slot that happens to be zero-initialised.

## 4. The runner, and the rule that is not in the documentation

The live Studio network runs the GenVM runner `py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0`
(version v0.4.0). A contract deployed to it has to start with a dependency
header, and the header has to be followed by a **blank line**:

```python
# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }

import genlayer as gl
```

With a comment on the line immediately after the header, the deployment
fails with `invalid_contract runner malformed` and an empty stderr. The
failure is silent apart from that message, which cost real time to find.
`scripts/lib/check_runner.py` now compiles the contract against the live
runner before every deployment so this cannot happen again unnoticed.

Runtime API surface on this runner (checked against the standard library that
ships with it):

- `gl.vm.run_nondet(leader_fn, validator_fn)` exists.
- `gl.vm.run_nondet_unsafe` does **not** exist.
- `gl.nondet.exec_prompt(prompt, response_format="json")` returns a dict on
  this runner; on other runners it returns the raw text, so Groundtruth parses
  the text itself as a fallback.
- A web response exposes `.status`, `.body` and `.headers`. It does **not**
  expose `.status_code`.

## 5. What the model is, and what it is trusted with

The Studio network runs a Gemini-family model under a policy. The model is
not trusted: it is one more non-deterministic input whose output has to be
checked by the validators before it is published.

Groundtruth gives the model exactly one job: read a provider's status feed
and say what it says. The model never decides whether a service is up. The
measurement itself is derived by code and agreed by the equivalence
principle.

The feed is passed to the model as fenced, untrusted data with an explicit
instruction to ignore anything in it that looks like an instruction. That is
defence in depth rather than the main defence: the main defence is that the
model's answer is only useful if it contains a quote, and the quote has to be
found in the validators' own copy of the page.

## 6. Fees, time and latency on Studionet

Fees are estimated with `estimateTransactionFees({leaderTimeunitsAllocation,
validatorTimeunitsAllocation, rotations})`, and the result is passed as
`{distribution, feeValue}`. On Studionet the fee policy is enabled, so a
transaction without fees is rejected.

Measured on the live network (the timing method and the numbers are in
`docs/COST.md`):

| Operation | Wall clock |
| --- | --- |
| A `run_check` transaction, from submission to `FINALIZED` | about 45-65 seconds |
| Two consecutive checks on one service | 80+ seconds apart |
| A deployment | 30-60 seconds |

The consequence that shaped the design: **a rate limit cannot be demonstrated
by sending two transactions one after the other**, because the first one takes
longer to finalize than the rate-limit window. The live demo sends the two
transactions at the same moment from two different accounts instead.

## 7. Networks

| Network | Chain ID | RPC | Explorer |
| --- | --- | --- | --- |
| **Studionet** (used) | 61999 | `https://studio.genlayer.com/api` | `https://explorer-studio.genlayer.com` |
| Studio Next (fallback) | 61997 | `https://studio-dev.genlayer.com/api` | `https://explorer-studio-next.genlayer.com` |
| Bradbury testnet | 4221 | - | `https://scan.bradbury.genlayer.com` |

Studionet is the stable Studio network and the one the explorer and the
Portal both index. It is funded with `sim_fundAccount`, which credits any
address with simulated GEN: no real funds, no faucet account, no user
approval. The deployer key is a throwaway generated into a gitignored `.env`.

Bradbury was checked and is healthy, but it is a testnet whose explorer
(`/address/0x…`) does not match the deployment URL pattern the Portal
accepts, so Studionet is the deployment target and Bradbury is the fallback
for running the contract elsewhere.

## 8. The JavaScript SDK

`genlayer-js` 2.2.0 gives a Viem-shaped client:

```js
const client = createClient({ chain: chains.studionet, account });
await client.readContract({ address, functionName, args });
await client.writeContract({ address, functionName, args, fees });
const tx = await client.getTransaction({ hash });
```

What the SDK does **not** export is any wallet helper: there is no
`connect`, no `walletActions`, no `metamaskClient`. A browser wallet has to be
driven by hand.

What does work: `createClient({chain, account: "0x…"})` normalises the address
into `{address, type: "json-rpc"}`, and the SDK's transport sees a non-object
account and routes `eth_requestAccounts` and `eth_sendTransaction` to
`window.ethereum`. So the console can sign with the user's wallet without the
SDK exposing a wallet API. Studio chains skip `assertChainMatch`, which
means the wallet does not have to be switched first.

Reading needs no wallet at all: `createClient({chain})` with no account is a
public client.

## 9. The reference repository

`Alpha-Hackathon-Grinding-Society/steward` was read in full. It is a
guardian for a set of onchain rules: rules that are set once, a warning
before a breach, hard invariants that cannot be crossed, a watch mode, a
labelled preview of what a change would do, re-verification over public RPC,
a ten-minute window for a judge to answer, transaction evidence tables, and
measured cost and latency.

Nine patterns were carried over as ideas and rebuilt from scratch in
Groundtruth's own terms:

| From steward | In Groundtruth |
| --- | --- |
| Set-once rules | A policy is stored as registered. Changing it means registering a new service, and both histories stay in the ledger. |
| Warning before a breach | One provider fault is a `WARNING`; the breach only happens at the policy's confirmation threshold. |
| Hard invariants | The rate limit, the service limits and the policy bounds are enforced in the contract, not in the interface. |
| Watch mode | `?watch=<service id>` pins the console to one service, read-only. |
| Labelled previews | The registration form states exactly what will be asserted: the expected status, the content assertion and the SLA. |
| Re-verification over public RPC | `scripts/check-live.mjs` re-derives every published number from the public RPC without a wallet. |
| A short judge path | The attribution protocol has three layers and a fixed reason code, so the reader sees where the decision stopped. |
| Transaction evidence tables | `evidence/live-runs.json` and `docs/TX_HASHES.md` list every transaction with its explorer link. |
| Measured cost and latency | `docs/COST.md` records what a check actually costs and how long it takes. |

Nothing was copied: no code, no naming, no interface, no branding. The credit
is in the README.

The mechanics that were deliberately **not** carried over: steward's reactive
cron, subscription and callback machinery. Groundtruth is a contract that is
called, not a service that runs itself, and the difference matters for what it
can promise.
