"use client";

import { useActionState, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { placeLegalHold, releaseLegalHold, type HoldState } from "@/app/settings/records/actions";
import { Field, FormMessage, TextInput } from "@/components/ui/field";

const initial: HoldState = { error: "" };

export type HoldRow = { id: string; scope: string; reason: string; placedOn: string };

/** Place a hold on the whole business or one job; release an open one. Owners and admins only. */
export function LegalHolds({ holds }: { holds: HoldRow[] }) {
  const [placeState, place, placing] = useActionState(placeLegalHold, initial);
  const [releaseState, release, releasing] = useActionState(releaseLegalHold, initial);
  const [scope, setScope] = useState<"business" | "job">("job");
  return (
    <div className="space-y-4">
      {holds.length ? (
        <ul className="divide-y divide-line rounded-control border border-line">
          {holds.map((hold) => (
            <li key={hold.id} className="space-y-2 p-4">
              <p className="text-sm font-semibold">{hold.scope}</p>
              <p className="text-sm text-ink-muted">
                {hold.reason} · since {hold.placedOn}
              </p>
              <details>
                <summary className="tap-target flex min-h-12 cursor-pointer items-center text-sm font-semibold text-brand">Release this hold</summary>
                <form action={release} className="mt-2 space-y-3">
                  <input type="hidden" name="holdId" value={hold.id} />
                  <Field label="Why it's being released (optional)">
                    <TextInput name="note" maxLength={500} placeholder="e.g. Claim settled" />
                  </Field>
                  <button
                    type="submit"
                    disabled={releasing}
                    className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line px-5 text-sm font-semibold disabled:opacity-60 sm:w-auto"
                  >
                    {releasing ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
                    Release hold
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No records are on hold.</p>
      )}
      <FormMessage error={releaseState.error} notice={releaseState.notice} />

      <details className="rounded-control border border-line">
        <summary className="tap-target flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold">Place a legal hold</summary>
        <form action={place} className="space-y-4 border-t border-line p-4">
          <fieldset>
            <legend className="text-sm font-medium">What to hold</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["job", "One job"],
                  ["business", "Everything in the business"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="tap-target flex min-h-12 items-center gap-2 rounded-control border border-line px-3 text-sm">
                  <input type="radio" name="scope" value={value} checked={scope === value} onChange={() => setScope(value)} className="h-4 w-4" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {scope === "job" ? (
            <Field label="Job number">
              <TextInput name="jobNumber" inputMode="numeric" required />
            </Field>
          ) : null}
          <Field label="Reason">
            <TextInput name="reason" required minLength={3} maxLength={500} placeholder="e.g. Customer dispute over the panel upgrade" />
          </Field>
          <button
            type="submit"
            disabled={placing}
            className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 text-sm font-semibold text-on-brand disabled:opacity-60 sm:w-auto"
          >
            {placing ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Place hold
          </button>
        </form>
      </details>
      <FormMessage error={placeState.error} notice={placeState.notice} />
    </div>
  );
}
