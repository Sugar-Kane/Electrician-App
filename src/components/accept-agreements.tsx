"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";

import { acceptAgreements, type AcceptState } from "@/app/settings/agreements/actions";
import { FormMessage } from "@/components/ui/field";

const initial: AcceptState = { error: "" };

export function AcceptAgreements() {
  const [state, action, pending] = useActionState(acceptAgreements, initial);
  return (
    <form action={action} className="space-y-3">
      <label className="tap-target flex min-h-12 items-start gap-3 text-sm">
        <input type="checkbox" name="agree" className="mt-1 h-4 w-4" required />
        I&apos;ve read these and accept them for my business.
      </label>
      <button
        type="submit"
        disabled={pending}
        className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 text-sm font-semibold text-on-brand disabled:opacity-60 sm:w-auto"
      >
        {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Accept
      </button>
      <FormMessage error={state.error} notice={state.notice} />
    </form>
  );
}
