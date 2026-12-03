# Cost

Everything in the time section was measured on the live Studionet network,
from the chain's own timestamps and the wall clock - not estimated. The
script that measures it is `scripts/measure-timing.mjs`, and the numbers it
produced are in `evidence/timings.json`.

## What a measurement costs

| | |
| --- | --- |
| Contract deployment | one transaction |
| A check | one transaction |
| A registration | one transaction |

Studionet has the fee policy enabled, so a transaction without fees is
rejected. The fees are estimated with the SDK's own estimator:

```js
const estimate = await client.estimateTransactionFees({
  leaderTimeunitsAllocation: 100n,
  validatorTimeunitsAllocation: 200n,
  rotations: [0n],
});
await client.writeContract({ address, functionName, args, fees: estimate });
```

The allocation is 100 timeunits for the leader and 200 for each validator,
which is the minimum that gives the validators enough room to run the
non-deterministic parts: the web fetch, and the model call.

The exact fee of a transaction depends on the work it does, so it is read
from the transaction receipt rather than typed in here. `evidence/live-runs.json`
holds the recorded runs; the fee each one paid is in the transaction record on
the explorer.

## What a measurement costs in time

Measured on the live Studionet network by `scripts/measure-timing.mjs`, which
writes `evidence/timings.json` and adds the same facts to every transaction in
`evidence/live-runs.json`.

Two components, both read from the chain rather than guessed:

| Component | How it was measured | Observed |
| --- | --- | --- |
| Submission to the consensus decision | the chain's own `created_timestamp` and `timestamp_awaiting_finalization`, for all 30 recorded transactions | 3-31 s, median 10 s |
| The finality window after the decision | a transaction that reverts on purpose (`run_check` for a service that does not exist), timed with the wall clock and subtracting its own decision time | 34 s |

The revert was chosen because it does the least possible work: it skips the
web fetch and the model call, so it measures the floor of the lifecycle. It
also writes nothing - the ledger held 18 records before it and 18 after it -
so no third party's API was called to make the measurement. The transaction is
[`0x22d42b03dac6d8eea65b47c9bcca586d91d069ecf1b2d93134da4d8e30a2ec6f`](https://explorer-studio.genlayer.com/tx/0x22d42b03dac6d8eea65b47c9bcca586d91d069ecf1b2d93134da4d8e30a2ec6f).

So, from submission to `FINALIZED`:

| Operation | Wall clock |
| --- | --- |
| A `run_check` - one endpoint, one feed, one model call | about 45-65 seconds |
| Two consecutive checks on one service | 80+ seconds apart, because the policy's floor is 30 seconds and the first one has to finalize first |
| A deployment | 30-60 seconds |

The number that matters is the first one. A check is not a fast call: the
validators have to fetch the endpoint, derive the answer, agree on it, and
then the transaction has to go through proposing and revealing before it
becomes final. Sixty seconds is the order of magnitude to plan for.

That is why the rate limit has a floor of 30 seconds, and why the live demo
has to send the transactions that should collide **at the same moment**: one
transaction sent after another waits for the first to finalize, which is
longer than the rate-limit window. The recorded group proves it - the three
transactions in `evidence/live-runs.json` carry the same submission second
(`1796274304`), three different senders, and exactly one was accepted.

## What it costs to run

Nothing. Groundtruth is a contract, not a service:

- There is no server, no database, no cron job and no background worker.
- There are no API keys, no subscriptions and no accounts to keep alive.
- The console is a static site that talks to the public RPC from the
  browser. There is no backend to host, scale or pay for.
- The deployer key is a throwaway generated into a gitignored `.env`. The
  network's `sim_fundAccount` credits it with simulated GEN. No real funds
  are involved, and no faucet account is needed.

The whole project can be hosted for free on a static host, and the deployed
console in `docs/DEPLOYMENTS.md` is exactly that.

## What a measurement costs the dependency

This is the part that is easy to forget. Every check makes the validators
fetch the endpoint, so a check costs the provider a request from every
validator. The rate limit exists for that reason:

- `min_interval_seconds` has a floor of 30 seconds, so no service can be
  asked more than twice a minute, however many callers there are.
- The limit is **per service, not per caller**, so adding callers does not
  add requests.
- A caller pays the transaction fee, so the cost of the request falls on
  whoever asked for the measurement rather than on the provider or on the
  protocol that depends on it.

The practical advice for an operator: set `min_interval_seconds` to what the
dependency can actually take. A public API that is rate-limited itself needs
a higher floor than 30 seconds. The policy is set once, at registration,
which means the limit is visible to everyone reading the service rather than
being a hidden parameter.
