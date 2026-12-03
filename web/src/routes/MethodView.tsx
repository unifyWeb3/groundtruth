// What a verdict means, and what it does not.
//
// This page exists because a measurement without its limits is a claim. It
// states what the contract actually guarantees, in the same order as the
// contract implements it.

export default function MethodView() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">How a verdict is reached</h1>
          <p className="page-subtitle">
            Five steps, in the order the contract performs them. Each step can stop the measurement,
            and the ledger says which step it stopped at.
          </p>
        </div>
      </div>

      <div className="prose">
        <section className="section">
          <h2>1. Fetch</h2>
          <p>
            The validators fetch the registered endpoint themselves, over https, from their own
            nodes. The contract never trusts a number that somebody handed it. If the endpoint
            cannot be reached at all, the check is recorded as{" "}
            <strong>unverifiable</strong>: not knowing is not evidence of failure, so the service
            state is left exactly as it was.
          </p>

          <h2>2. Derive</h2>
          <p>
            The response is compared with the policy the service was registered under: the status
            code it had to answer with, and the content it had to contain - a marker string, or a
            value at a JSON path. The derivation is put to the equivalence principle, so the
            validators have to reach the same answer before it counts as a measurement.
          </p>

          <h2>3. Agree</h2>
          <p>
            The measurement is only a measurement if the validators accept it. When they do not, the
            transaction ends undetermined and{" "}
            <strong>nothing is written</strong>. There is no partial credit and no best effort
            record: an unverified result is not published at all.
          </p>

          <h2>4. Attribute</h2>
          <p>
            A failure is a question for the provider: was this their fault, or work they announced
            in advance? The contract answers it in three layers, and the validators check all of
            them.
          </p>
          <ul>
            <li>
              <strong>The provider&apos;s own machine-readable status.</strong> When the incident
              feed is a Statuspage-compatible document, it publishes an overall indicator and the
              incidents and maintenance windows that are still open. Those are facts, and the
              validators check them in their own copy of the feed. The model cannot contradict
              them: if it reads the feed differently, the failure is recorded as unattributed
              rather than blamed on either side.
            </li>
            <li>
              <strong>The quote.</strong> Whatever the verdict, the leader has to cite a piece of
              the feed that contains the claim, and the validators look for that quote in their own
              copy. A quote that is not really there is rejected, so a leader cannot assert evidence
              it does not have.
            </li>
            <li>
              <strong>The date.</strong> A quote is evidence for a claim about now, so the contract
              dates the receipt it accepts and refuses one that is about another day, or about a
              plan for later. The rule refutes staleness rather than proving currency: a feed that
              dates nothing is not shown to be stale.
            </li>
          </ul>
          <p>
            The model reads the feed and supplies the verdict, the reason code, the incident
            reference and the quote. The feed is passed to it as fenced, untrusted data, with an
            explicit instruction to ignore anything in it that looks like an instruction.
          </p>
          <p>
            If blame cannot be proven, the failure is still recorded - with no blame - and it counts
            against coverage rather than against the provider&apos;s uptime. The measurement is never
            thrown away.
          </p>

          <h2>5. Account</h2>
          <p>
            Only after consensus does anything change. A passing check resets the failure streak. A
            provider fault extends it, and once it reaches the policy&apos;s confirmation threshold
            the service is marked breached. Planned work counts as billable but does not count as a
            fault. An unverifiable result lowers coverage instead of uptime.
          </p>
        </section>

        <section className="section">
          <h2>What a verdict means</h2>
          <ul>
            <li>
              <strong>HEALTHY</strong> - the last conclusive check passed and no failure is
              outstanding.
            </li>
            <li>
              <strong>WARNING</strong> - a failure was seen but not blamed: either a provider fault
              that has not yet reached the confirmation threshold, or a failure whose attribution
              could not be proven.
            </li>
            <li>
              <strong>BREACHED</strong> - consecutive provider faults reached the policy&apos;s
              confirmation threshold.
            </li>
            <li>
              <strong>UNKNOWN</strong> - nothing conclusive has been measured yet.
            </li>
          </ul>

          <h2>What a verdict does not mean</h2>
          <ul>
            <li>
              It is not an audit of the provider, and not a claim about their whole service. It is
              one measurement of one endpoint at one moment.
            </li>
            <li>
              It does not move money. The credit entitlement is a published number that another
              contract can read; nothing is held, escrowed or paid out by this contract.
            </li>
            <li>
              The model reads the feed; it does not decide the outcome where the provider publishes
              a machine-readable status. Where it does decide, the decision is only accepted if the
              quote it cites is really in the feed.
            </li>
            <li>
              A measurement is only as good as the endpoint that was checked. If the dependency
              behind that endpoint is broken, this contract measures the wrong thing.
            </li>
            <li>
              Coverage is part of the verdict. When too many checks were inconclusive, the contract
              publishes no verdict at all rather than a flattering one.
            </li>
          </ul>

          <h2>The states of a service</h2>
          <p>
            The contract publishes four states and two counters. <code>get_health</code> returns the
            state, <code>get_measured_uptime_bps</code>, <code>get_coverage_bps</code> and{" "}
            <code>get_credit_bps</code> return the numbers, so another contract can branch on them
            without parsing anything.
          </p>
        </section>
      </div>
    </>
  );
}
