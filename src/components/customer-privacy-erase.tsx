"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";

import { eraseCustomerInformation, type EraseState } from "@/app/customers/[customerId]/actions";
import { Field, FormMessage, TextInput } from "@/components/ui/field";

const initial: EraseState = { error: "" };

/** A customer's request to delete their information, carried out in one step. Owners and admins only. */
export function CustomerPrivacyErase({ customerId }: { customerId: string }) {
  const [state, action, pending] = useActionState(eraseCustomerInformation, initial);
  return (
    <section className="mt-3 rounded-panel border border-line bg-surface p-4 sm:p-5">
      <details>
        <summary className="tap-target flex min-h-12 cursor-pointer items-center text-sm font-semibold">Customer asked to delete their information</summary>
        <form action={action} className="mt-3 space-y-3">
          <input type="hidden" name="customerId" value={customerId} />
          <p className="text-sm text-ink-muted">
            Removes their messages, call transcripts, notes, email and phone. Contracts, invoices and payments that have to be kept stay, with the name and address on them. If they opted out of texts, their number is kept only to keep honoring that. This can&apos;t be undone.
          </p>
          <Field label="How they asked (optional)">
            <TextInput name="note" maxLength={1000} placeholder="e.g. Emailed on Dec 4 asking to delete their data" />
          </Field>
          <Field label="Type ERASE to confirm">
            <TextInput name="confirm" autoComplete="off" required />
          </Field>
          <button
            type="submit"
            disabled={pending}
            className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-critical px-5 text-sm font-semibold text-critical disabled:opacity-60 sm:w-auto"
          >
            {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Erase their information
          </button>
          <FormMessage error={state.error} notice={state.notice} />
        </form>
      </details>
    </section>
  );
}
