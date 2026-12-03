// What a verdict looks like, before you have any data.
//
// Every case on this page is a labelled fixture: it says what the contract
// does in that situation, and it links to the live contract where the real
// measurements are. Nothing here is a screenshot of a happy path - the
// unverified cases are on the page too, because a product that only shows
// the cases that work is not showing the reader what it does.

import { AttributionBadge, StateBadge } from "../components/Badges.tsx";
import { PageHead } from "../components/Layout.tsx";
import { explorerAddressUrl } from "../lib/config.ts";

interface Fixture {
  title: string;
  endpoint: string;
  expectedStatus: string;
  status: "UP" | "DOWN" | "UNVERIFIABLE";
  state: 0 | 1 | 2 | 3;
  attribution: "NONE" | "PROVIDER_FAULT" | "PLANNED" | "UNVERIFIABLE";
  because: string;
  teaches: string;
}

const FIXTURES: Fixture[] = [
  {
    title: "A healthy JSON API",
    endpoint: "https://jsonplaceholder.typicode.com/todos/1",
    expectedStatus: "200, with userId == 1",
    status: "UP",
    state: 1,
    attribution: "NONE",
    because:
      "The endpoint answered 200 and the body contained the value the policy asks for, so the check passed.",
    teaches: "A passing check is a measurement too: it is what the uptime figure is made of.",
  },
  {
    title: "A healthy page",
    endpoint: "https://example.com",
    expectedStatus: "200, with the marker \"Example Domain\"",
    status: "UP",
    state: 1,
    attribution: "NONE",
    because:
      "The endpoint answered 200 and the body contained the marker the policy requires.",
    teaches: "A content assertion catches a dependency that answers but answers wrongly.",
  },
  {
    title: "A dependency that answers as promised",
    endpoint: "https://api.github.com/repos/<owner>/<missing repository>",
    expectedStatus: "404",
    status: "UP",
    state: 1,
    attribution: "NONE",
    because:
      "The endpoint answered 404, which is exactly what the policy declared it would answer. A 404 that was promised is a healthy answer.",
    teaches:
      "The expected status is part of the policy. Without it, a 404 would be recorded as an outage, which would be a lie.",
  },
  {
    title: "A failing endpoint with no incident feed",
    endpoint: "https://postman-echo.com/status/503",
    expectedStatus: "200",
    status: "DOWN",
    state: 2,
    attribution: "UNVERIFIABLE",
    because:
      "The endpoint answered 503 and the policy says a healthy answer is 200. No incident feed was configured, so there was no evidence to blame anybody with. The failure is recorded, nobody is blamed, and it counts against coverage.",
    teaches:
      "No evidence, no blame. The measurement survives; the credit does not.",
  },
  {
    title: "A failing endpoint next to a machine-readable status feed",
    endpoint: "https://postman-echo.com/status/503",
    expectedStatus: "200",
    status: "DOWN",
    state: 2,
    attribution: "PROVIDER_FAULT",
    because:
      "The endpoint answered 503 while the provider's own machine-readable status published that everything was operational. The provider's status line is the evidence, and the validators check it in their own copy of the feed.",
    teaches:
      "The provider's own machine-readable status decides the direction of the verdict. The model cannot contradict it. Two consecutive faults breach the service; the first one only warns.",
  },
  {
    title: "A failing endpoint next to a status page only a reader can judge",
    endpoint: "https://postman-echo.com/status/503",
    expectedStatus: "200",
    status: "DOWN",
    state: 2,
    attribution: "PROVIDER_FAULT",
    because:
      "The endpoint answered 503 and the provider's published page says it is operating normally. The model reads the page, and the sentence it quotes is checked against the validators' own copy of that page.",
    teaches:
      "The model does the reading; the quote is what binds its answer to the page. An answer without a quote is not published.",
  },
  {
    title: "An endpoint that cannot be reached",
    endpoint: "https://<host that does not resolve>",
    expectedStatus: "200",
    status: "UNVERIFIABLE",
    state: 0,
    attribution: "NONE",
    because:
      "The endpoint could not be fetched at all. Not knowing is not evidence of failure, so the service state was left exactly as it was.",
    teaches:
      "An unreachable dependency lowers coverage. It never counts against the provider's uptime.",
  },
  {
    title: "A failure whose evidence is about another day",
    endpoint: "https://postman-echo.com/status/503",
    expectedStatus: "200",
    status: "DOWN",
    state: 2,
    attribution: "UNVERIFIABLE",
    because:
      "The endpoint failed and the feed was full of real sentences about real events, but none of them was about now. The contract dates the receipt it accepts, so a sentence from another day cannot be published as the explanation, and the failure is recorded without blame.",
    teaches:
      "A quote proves that a sentence exists; it does not by itself prove that the sentence is about now.",
  },
  {
    title: "Planned maintenance",
    endpoint: "https://<endpoint of a provider with an announced window>",
    expectedStatus: "200",
    status: "DOWN",
    state: 2,
    attribution: "PLANNED",
    because:
      "The endpoint failed during a window the provider announced in advance. The announcement is the evidence.",
    teaches:
      "Planned work is billable but is not a fault: it does not count against the uptime target and it does not breach the service.",
  },
];

export default function SamplesView({ contract }: { contract: string }) {
  return (
    <>
      <PageHead
        title="Sample measurements"
        subtitle="What the contract does in each situation, labelled with the reason. The unverified cases are here on purpose: a product that only shows the cases that work is not telling you what it does."
      />

      <div className="fixture-note">
        <p>
          These are labelled fixtures, not screenshots. They describe the behaviour the contract
          implements and the test suite covers. The live measurements from the deployed contract
          are on the service register.
        </p>
      </div>

      <section className="section">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Situation</th>
                <th>Outcome</th>
                <th>Attribution</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {FIXTURES.map((fixture) => (
                <tr key={fixture.title}>
                  <td>
                    <strong>{fixture.title}</strong>
                    <div className="mono" style={{ color: "var(--ink-faint)" }}>
                      {fixture.endpoint}
                    </div>
                    <div style={{ color: "var(--ink-faint)" }}>
                      healthy answer: {fixture.expectedStatus}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        fixture.status === "UP"
                          ? "badge-healthy"
                          : fixture.status === "DOWN"
                            ? "badge-breached"
                            : "badge-unverifiable"
                      }`}
                    >
                      {fixture.status}
                    </span>
                    <div style={{ marginTop: "var(--space-1)" }}>
                      <StateBadge state={fixture.state} />
                    </div>
                  </td>
                  <td>
                    <AttributionBadge attribution={fixture.attribution} />
                  </td>
                  <td>
                    {fixture.because}
                    <div
                      style={{
                        color: "var(--ink-muted)",
                        marginTop: "var(--space-2)",
                        fontSize: "13px",
                      }}
                    >
                      {fixture.teaches}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {contract ? (
        <section className="section">
          <div className="card">
            <h2 className="section-title">The live version of this</h2>
            <p className="page-subtitle">
              The contract that produced the live measurements is{" "}
              <a className="mono" href={explorerAddressUrl(contract)}>
                {contract}
              </a>
              . Every service it has measured is on the{" "}
              <a href="#/">service register</a>, with the evidence for each verdict.
            </p>
          </div>
        </section>
      ) : null}
    </>
  );
}
