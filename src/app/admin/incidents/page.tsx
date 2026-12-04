import type { Metadata } from "next";
import Link from "next/link";

import { AdminTime } from "@/components/admin-time";
import { Empty, Pill } from "@/components/admin-ui";
import { requirePlatformAdmin } from "@/lib/admin-console";
import { breachClocks, incidentFacts, nextClock } from "@/lib/breach-clocks";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";
import { declareIncident } from "./actions";

export const metadata: Metadata = { title: "Incidents | Volteira support", robots: { index: false, follow: false } };

const ZONE = "America/Los_Angeles";
const inputClass = "mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base";

/** Every security incident, open first, with the next notification deadline. */
export default async function AdminIncidentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePlatformAdmin();
  const { error } = await searchParams;
  const supabase = asFlexibleClient(await createClient());
  const { data } = await supabase
    .from("security_incidents")
    .select("id, number, title, discovered_at, classification, data_owner, ca_residents, law_enforcement_delay, tenants_notified_at, residents_notified_at, ag_sample_sent_at, closed_at")
    .order("closed_at", { ascending: true, nullsFirst: true })
    .order("discovered_at", { ascending: false });
  const rows = (data ?? []) as Record<string, unknown>[];
  const now = new Date();

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Security incidents</h1>
      <p className="text-sm text-ink-muted">
        Follow the incident response plan. Discovery starts the notification clocks. Deadlines come from the compliance register and must be confirmed with counsel. Don&apos;t put personal information here.
      </p>
      {error ? <p className="rounded-control border border-critical/30 bg-critical-bg p-3 text-sm text-critical">{error}</p> : null}

      {rows.length === 0 ? (
        <Empty>No incidents recorded.</Empty>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => {
            const clock = row.closed_at ? null : nextClock(breachClocks(incidentFacts(row), now));
            return (
              <li key={String(row.id)}>
                <Link href={`/admin/incidents/${row.id}`} className="block rounded-control border border-line bg-surface p-4 hover:border-brand/40">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold">
                      #{String(row.number)} · {String(row.title)}
                    </p>
                    <span className="flex flex-wrap gap-2">
                      <Pill tone={row.classification === "confirmed_breach" ? "problem" : row.classification === "not_a_breach" ? "good" : "waiting"}>
                        {String(row.classification).replace(/_/g, " ")}
                      </Pill>
                      <Pill tone={row.closed_at ? "good" : "neutral"}>{row.closed_at ? "closed" : "open"}</Pill>
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-faint">
                    Discovered <AdminTime iso={String(row.discovered_at)} timeZone={ZONE} />
                    {clock ? (
                      <span className={clock.status === "overdue" ? "font-semibold text-critical" : ""}>
                        {" · "}
                        {clock.duty}
                        {clock.dueAt ? (
                          <>
                            {clock.status === "overdue" ? ", overdue since " : " by "}
                            <AdminTime iso={clock.dueAt} timeZone={ZONE} />
                          </>
                        ) : (
                          ", now"
                        )}
                      </span>
                    ) : null}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <details className="rounded-panel border border-line bg-surface">
        <summary className="tap-target flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold">Declare an incident</summary>
        <form action={declareIncident} className="space-y-3 border-t border-line p-4">
          <label className="block text-sm font-medium">
            Short title
            <input name="title" required minLength={3} maxLength={200} className={inputClass} placeholder="e.g. Service key exposed in a public repo" />
          </label>
          <label className="block text-sm font-medium">
            Discovered (Pacific time)
            <input name="discoveredAt" type="datetime-local" required className={inputClass} />
          </label>
          <label className="block text-sm font-medium">
            How it was discovered
            <textarea name="discoveryMethod" maxLength={1000} rows={3} className="mt-1 block w-full rounded-control border border-line bg-surface px-3 py-2 text-base" />
          </label>
          <button type="submit" className="tap-target inline-flex min-h-12 w-full items-center justify-center rounded-control bg-brand px-5 text-sm font-bold text-on-brand sm:w-auto">
            Declare
          </button>
        </form>
      </details>
    </div>
  );
}
