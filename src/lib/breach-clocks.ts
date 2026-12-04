/**
 * The notification clocks for a security incident (docs/security/
 * INCIDENT-RESPONSE-PLAN.md section 5). Import-free, so it is tested directly.
 *
 * The periods are the ones in the compliance register (CA-004-002, -005,
 * -006). Civil Code 1798.82 itself has not been read from the official source
 * yet (leginfo blocked automated access on 2026-12-04), so every clock carries
 * verification "pending" and the incident page says to confirm with counsel.
 * Nothing here decides whether notice is legally required: that decision is
 * recorded on the incident by a person, with counsel.
 */

export const INCIDENT_CLASSIFICATIONS = ["suspected", "confirmed_breach", "not_a_breach"] as const;
export type IncidentClassification = (typeof INCIDENT_CLASSIFICATIONS)[number];

/** Whose data was involved: a tenant's customers (Volteira is their service provider), Volteira's own users, or both. */
export const DATA_OWNERS = ["tenant", "volteira", "both"] as const;
export type DataOwner = (typeof DATA_OWNERS)[number];

export type IncidentFacts = {
  discoveredAt: string;
  classification: IncidentClassification;
  dataOwner: DataOwner;
  /** California residents notified or to be notified; null when not yet known. */
  caResidents: number | null;
  /** A written law-enforcement request to delay, if any. */
  lawEnforcementDelay: boolean;
  tenantsNotifiedAt: string | null;
  residentsNotifiedAt: string | null;
  agSampleSentAt: string | null;
};

export type ClockStatus = "done" | "due" | "overdue" | "paused" | "waiting" | "not_applicable";

export type Clock = {
  id: "tell_tenants" | "notify_residents" | "ag_sample";
  duty: string;
  /** ISO instant the duty is due by, or null (immediately, or not yet known). */
  dueAt: string | null;
  doneAt: string | null;
  status: ClockStatus;
  basis: string;
  verification: "pending";
};

const DAY = 86_400_000;
const plusDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY).toISOString();

function timed(dueAt: string, doneAt: string | null, now: Date): ClockStatus {
  if (doneAt) return "done";
  return now.getTime() > Date.parse(dueAt) ? "overdue" : "due";
}

export function breachClocks(facts: IncidentFacts, now: Date): Clock[] {
  const confirmed = facts.classification === "confirmed_breach";
  const tenantData = facts.dataOwner === "tenant" || facts.dataOwner === "both";
  const ownData = facts.dataOwner === "volteira" || facts.dataOwner === "both";

  // Volteira as service provider tells the data owner (the tenant) immediately.
  const tellTenants: Clock = {
    id: "tell_tenants",
    duty: "Tell the affected businesses",
    dueAt: null,
    doneAt: facts.tenantsNotifiedAt,
    status: facts.tenantsNotifiedAt
      ? "done"
      : facts.classification === "not_a_breach" || !tenantData
        ? "not_applicable"
        : confirmed
          ? "overdue"
          : "waiting",
    basis: "Immediately after discovery (register CA-004-006)",
    verification: "pending",
  };

  // Volteira notifies residents for data it owns; a tenant notifies its own customers.
  const residentsDue = plusDays(facts.discoveredAt, 30);
  const notifyResidents: Clock = {
    id: "notify_residents",
    duty: "Notify affected California residents",
    dueAt: residentsDue,
    doneAt: facts.residentsNotifiedAt,
    status: facts.residentsNotifiedAt
      ? "done"
      : !ownData || facts.classification === "not_a_breach"
        ? "not_applicable"
        : !confirmed
          ? "waiting"
          : facts.lawEnforcementDelay
            ? "paused"
            : timed(residentsDue, null, now),
    basis: "Without unreasonable delay and within 30 calendar days of discovery, subject to permitted delays (register CA-004-002)",
    verification: "pending",
  };

  // A sample copy to the Attorney General when more than 500 California residents are notified.
  const agApplies = ownData && confirmed && (facts.caResidents ?? 0) > 500;
  const agDue = facts.residentsNotifiedAt ? plusDays(facts.residentsNotifiedAt, 15) : null;
  const agSample: Clock = {
    id: "ag_sample",
    duty: "Send a sample notice to the California Attorney General",
    dueAt: agApplies ? agDue : null,
    doneAt: facts.agSampleSentAt,
    status: facts.agSampleSentAt
      ? "done"
      : !agApplies
        ? facts.caResidents === null && ownData && confirmed
          ? "waiting"
          : "not_applicable"
        : agDue
          ? timed(agDue, null, now)
          : "waiting",
    basis: "Within 15 calendar days of notifying residents, when more than 500 California residents are notified (register CA-004-005)",
    verification: "pending",
  };

  return [tellTenants, notifyResidents, agSample];
}

/** The soonest clock still running, for the incident list. */
export function nextClock(clocks: readonly Clock[]): Clock | null {
  const running = clocks.filter((clock) => clock.status === "overdue" || clock.status === "due");
  running.sort((a, b) => (a.status === "overdue" ? -1 : 0) - (b.status === "overdue" ? -1 : 0) || Date.parse(a.dueAt ?? "") - Date.parse(b.dueAt ?? ""));
  return running[0] ?? null;
}

/** An incident row (security_incidents) as the clocks read it. */
export function incidentFacts(row: Record<string, unknown>): IncidentFacts {
  const iso = (value: unknown) => (typeof value === "string" && value ? value : null);
  const classification = (INCIDENT_CLASSIFICATIONS as readonly string[]).includes(String(row.classification))
    ? (row.classification as IncidentClassification)
    : "suspected";
  const dataOwner = (DATA_OWNERS as readonly string[]).includes(String(row.data_owner)) ? (row.data_owner as DataOwner) : "tenant";
  return {
    discoveredAt: String(row.discovered_at),
    classification,
    dataOwner,
    caResidents: typeof row.ca_residents === "number" ? row.ca_residents : null,
    lawEnforcementDelay: Boolean(row.law_enforcement_delay),
    tenantsNotifiedAt: iso(row.tenants_notified_at),
    residentsNotifiedAt: iso(row.residents_notified_at),
    agSampleSentAt: iso(row.ag_sample_sent_at),
  };
}
