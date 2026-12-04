import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminTime } from "@/components/admin-time";
import { Pill } from "@/components/admin-ui";
import { listOrganizations, myAdminRole, requirePlatformAdmin } from "@/lib/admin-console";
import { breachClocks, incidentFacts, type ClockStatus } from "@/lib/breach-clocks";
import { isoToZonedWallClock } from "@/lib/schedule-labels";
import { asFlexibleClient } from "@/lib/supabase/flexible";
import { createClient } from "@/lib/supabase/server";
import { noteIncident, updateIncident } from "../actions";

export const metadata: Metadata = { title: "Incident | Volteira support", robots: { index: false, follow: false } };

const ZONE = "America/Los_Angeles";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inputClass = "mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base";
const areaClass = "mt-1 block w-full rounded-control border border-line bg-surface px-3 py-2 text-base";

const STATUS: Record<ClockStatus, { label: string; tone: "good" | "waiting" | "problem" | "neutral" }> = {
  done: { label: "Done", tone: "good" },
  due: { label: "Due", tone: "waiting" },
  overdue: { label: "Overdue", tone: "problem" },
  paused: { label: "Paused (law enforcement)", tone: "waiting" },
  waiting: { label: "Waiting on a decision", tone: "neutral" },
  not_applicable: { label: "Doesn't apply", tone: "neutral" },
};

/** One incident: the clocks, the facts, the notification record and the timeline. */
export default async function AdminIncidentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await requirePlatformAdmin();
  const { id } = await params;
  const { error, saved } = await searchParams;
  if (!UUID.test(id)) notFound();
  const supabase = asFlexibleClient(await createClient());
  const [{ data: incident }, { data: events }, organizations, role] = await Promise.all([
    supabase.from("security_incidents").select("*").eq("id", id).maybeSingle(),
    supabase.from("security_incident_events").select("id, at, entry").eq("incident_id", id).order("at", { ascending: true }),
    listOrganizations(),
    myAdminRole(),
  ]);
  if (!incident) notFound();
  const row = incident as Record<string, unknown>;
  const text = (key: string) => (typeof row[key] === "string" ? String(row[key]) : "");
  const local = (key: string) => (text(key) ? isoToZonedWallClock(text(key), ZONE) : "");
  const clocks = breachClocks(incidentFacts(row), new Date());
  const affected = new Set(Array.isArray(row.affected_organization_ids) ? (row.affected_organization_ids as string[]) : []);
  const closed = Boolean(row.closed_at);
  const canChange = role === "owner";

  return (
    <div className="space-y-4">
      <Link href="/admin/incidents" className="text-sm font-semibold text-brand underline">
        All incidents
      </Link>
      <h1 className="text-xl font-semibold">
        #{String(row.number)} · {text("title")}
      </h1>
      {error ? <p className="rounded-control border border-critical/30 bg-critical-bg p-3 text-sm text-critical">{error}</p> : null}
      {saved ? <p className="rounded-control border border-positive/25 bg-positive-bg p-3 text-sm text-positive">Saved, and added to the timeline.</p> : null}

      <section className="rounded-panel border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold">Notification clocks</h2>
        <p className="mt-1 text-xs text-ink-faint">
          From the compliance register. Civil Code 1798.82 hasn&apos;t been verified from the official text yet, so confirm every deadline with counsel.
        </p>
        <ul className="mt-3 divide-y divide-line">
          {clocks.map((clock) => (
            <li key={clock.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-medium">{clock.duty}</p>
                <p className="text-xs text-ink-muted">{clock.basis}</p>
              </div>
              <div className="flex flex-col items-start gap-1 sm:items-end">
                <Pill tone={STATUS[clock.status].tone}>{STATUS[clock.status].label}</Pill>
                <span className="text-xs text-ink-muted">
                  {clock.doneAt ? (
                    <>
                      Done <AdminTime iso={clock.doneAt} timeZone={ZONE} />
                    </>
                  ) : clock.dueAt && clock.status !== "not_applicable" ? (
                    <>
                      By <AdminTime iso={clock.dueAt} timeZone={ZONE} />
                    </>
                  ) : clock.id === "tell_tenants" && clock.status !== "not_applicable" ? (
                    "Immediately"
                  ) : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-panel border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold">Facts and notifications</h2>
        {closed ? <p className="mt-1 text-sm text-ink-muted">Closed. Add a timeline note to record anything further.</p> : null}
        <form action={updateIncident} className="mt-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="updatedAt" value={text("updated_at")} />
          <fieldset disabled={closed || !canChange} className="space-y-3 disabled:opacity-60">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Discovered (Pacific time)
                <input name="discoveredAt" type="datetime-local" required defaultValue={local("discovered_at")} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Classification
                <select name="classification" defaultValue={text("classification")} className={inputClass}>
                  <option value="suspected">Suspected, still investigating</option>
                  <option value="confirmed_breach">Confirmed breach</option>
                  <option value="not_a_breach">Not a breach</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                Whose data
                <select name="dataOwner" defaultValue={text("data_owner")} className={inputClass}>
                  <option value="tenant">Businesses&apos; customers (Volteira is service provider)</option>
                  <option value="volteira">Volteira&apos;s own users</option>
                  <option value="both">Both</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                California residents affected
                <input name="caResidents" inputMode="numeric" pattern="[0-9]*" defaultValue={row.ca_residents == null ? "" : String(row.ca_residents)} className={inputClass} placeholder="Unknown" />
              </label>
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Affected businesses</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {organizations.map((organization) => (
                  <label key={organization.id} className="tap-target flex min-h-12 items-center gap-2 rounded-control border border-line px-3 text-sm">
                    <input type="checkbox" name="organizations" value={organization.id} defaultChecked={affected.has(organization.id)} className="h-4 w-4" />
                    {organization.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block text-sm font-medium">
              Systems involved
              <textarea name="systems" rows={2} maxLength={2000} defaultValue={text("systems")} className={areaClass} />
            </label>
            <label className="block text-sm font-medium">
              Kinds of data (no actual data)
              <textarea name="dataTypes" rows={2} maxLength={2000} defaultValue={text("data_types")} className={areaClass} />
            </label>
            <label className="block text-sm font-medium">
              Law-enforcement request to delay (who, when, in writing)
              <textarea name="lawEnforcementDelay" rows={2} maxLength={2000} defaultValue={text("law_enforcement_delay")} className={areaClass} />
            </label>
            <label className="block text-sm font-medium">
              Notification decision and its basis (with counsel)
              <textarea name="noticeDecision" rows={3} maxLength={4000} defaultValue={text("notice_decision")} className={areaClass} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-sm font-medium">
                Businesses told
                <input name="tenantsNotifiedAt" type="datetime-local" defaultValue={local("tenants_notified_at")} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Residents notified
                <input name="residentsNotifiedAt" type="datetime-local" defaultValue={local("residents_notified_at")} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">
                Attorney General sample sent
                <input name="agSampleSentAt" type="datetime-local" defaultValue={local("ag_sample_sent_at")} className={inputClass} />
              </label>
            </div>
            <button type="submit" className="tap-target inline-flex min-h-12 w-full items-center justify-center rounded-control bg-brand px-5 text-sm font-bold text-on-brand sm:w-auto">
              Save
            </button>
          </fieldset>
        </form>
      </section>

      <section className="rounded-panel border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold">Timeline</h2>
        <ol className="mt-3 space-y-2">
          {((events ?? []) as Record<string, unknown>[]).map((event) => (
            <li key={String(event.id)} className="text-sm">
              <span className="text-xs text-ink-faint">
                <AdminTime iso={String(event.at)} timeZone={ZONE} />
              </span>
              <p className="whitespace-pre-wrap">{String(event.entry)}</p>
            </li>
          ))}
        </ol>
        {canChange ? (
          <form action={noteIncident} className="mt-4 space-y-3">
            <input type="hidden" name="id" value={id} />
            <label className="block text-sm font-medium">
              Add to the timeline
              <textarea name="entry" required rows={3} maxLength={4000} className={areaClass} placeholder="What was done, by whom" />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="submit" className="tap-target inline-flex min-h-12 items-center justify-center rounded-control border border-line px-5 text-sm font-semibold">
                Add note
              </button>
              {!closed ? (
                <button type="submit" name="close" value="1" className="tap-target inline-flex min-h-12 items-center justify-center rounded-control border border-critical px-5 text-sm font-semibold text-critical">
                  Add note and close incident
                </button>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">Only the platform owner can change an incident.</p>
        )}
      </section>
    </div>
  );
}
