// The service register: the console's first screen.
//
// There is no hero and no marketing copy here. The reader arrives with one
// question - is the dependency I rely on behaving as its owner claims - and
// this screen answers it with the state of every registered service, the
// evidence behind it, and a link to the receipts.

import { EmptyState, Metric, StateBadge, VerdictBadge } from "../components/Badges.tsx";
import { ErrorNote, Loading, PageHead, useAsync } from "../components/Layout.tsx";
import { fetchCheckCount, fetchServiceCount, fetchServices } from "../lib/client.ts";
import { bpsToPercent, relativeTime } from "../lib/format.ts";
import type { ServiceSummary } from "../lib/types.ts";

export default function RegisterView({ watchId }: { watchId: number | null }) {
  const services = useAsync<ServiceSummary[]>(fetchServices, []);
  const counts = useAsync(
    async () => ({
      services: await fetchServiceCount(),
      checks: await fetchCheckCount(),
    }),
    [],
  );

  const list = services.data ?? [];
  const measured = list.filter((service) => service.verdict === "MEASURED").length;
  const breached = list.filter((service) => service.state === 3).length;
  const warning = list.filter((service) => service.state === 2).length;
  const totalChecks = list.reduce((sum, service) => sum + service.checks_total, 0);
  const averageUptime =
    list.length === 0
      ? 0
      : Math.floor(list.reduce((sum, service) => sum + service.uptime_bps, 0) / list.length);

  return (
    <>
      <PageHead
        title="Service register"
        subtitle="Every dependency whose behaviour is being measured, with the state the contract published for it. Select a service for its policy, its decision pipeline and its ledger."
        actions={
          <a className="button button-primary" href="#/new-service">
            Register a dependency
          </a>
        }
      />

      {watchId !== null ? (
        <div className="banner banner-info">
          <p>
            <strong>Watch mode.</strong> This page is pinned to service {watchId}. It is read-only:
            nothing here can sign a transaction.
          </p>
        </div>
      ) : null}

      {services.error ? <ErrorNote message={services.error} /> : null}
      {counts.error ? <ErrorNote message={counts.error} /> : null}

      {services.loading && !services.data ? <Loading /> : null}

      {services.data ? (
        <>
          <section className="section">
            <div className="metric-grid">
              <Metric label="Registered services" value={counts.data?.services ?? list.length} />
              <Metric label="Measurements taken" value={totalChecks} />
              <Metric
                label="With a published verdict"
                value={measured}
                note={`${list.length - measured} still short of evidence`}
              />
              <Metric
                label="Average uptime"
                value={bpsToPercent(averageUptime)}
                note="Across every service with a measurement"
              />
              <Metric
                label="Breached"
                value={breached}
                note={warning > 0 ? `${warning} under warning` : "None under warning"}
              />
            </div>
          </section>

          <section className="section">
            <h2 className="section-title">Registered dependencies</h2>
            {list.length === 0 ? (
              <EmptyState
                title="No service is registered yet"
                action={
                  <a className="button button-primary" href="#/new-service">
                    Register the first dependency
                  </a>
                }
              >
                The register is empty because nothing has been registered on this contract yet.
                Register a public endpoint and its SLA policy, then run a check: the validators
                fetch the endpoint themselves and publish what they found.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>State</th>
                      <th>Verdict</th>
                      <th className="numeric">Uptime</th>
                      <th className="numeric">Coverage</th>
                      <th className="numeric">Checks</th>
                      <th>Last check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((service) => (
                      <tr key={service.id}>
                        <td>
                          <a className="row-link" href={`#/service/${service.id}`}>
                            {service.name}
                          </a>
                          <div className="mono" style={{ color: "var(--ink-faint)" }}>
                            #{service.id} · {service.owner.slice(0, 10)}…
                          </div>
                        </td>
                        <td>
                          <StateBadge state={service.state} />
                        </td>
                        <td>
                          <VerdictBadge verdict={service.verdict} />
                        </td>
                        <td className="numeric">
                          {service.checks_total === 0 ? "—" : bpsToPercent(service.uptime_bps)}
                        </td>
                        <td className="numeric">
                          {service.checks_total === 0 ? "—" : bpsToPercent(service.coverage_bps)}
                        </td>
                        <td className="numeric">{service.checks_total}</td>
                        <td>{relativeTime(service.last_check_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
