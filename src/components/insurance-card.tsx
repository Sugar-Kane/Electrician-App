"use client";

import { useActionState, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { saveInsurance, type InsuranceState } from "@/app/settings/business/actions";
import { Field, FormMessage, TextInput } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";

const initial: InsuranceState = { error: "" };

export type InsuranceDetails = { cglStatus: string; cglInsurer: string; cglInsurerPhone: string; wcStatus: string };

const CGL_CHOICES = [
  { value: "", label: "Not entered" },
  { value: "insured", label: "We carry liability insurance" },
  { value: "none", label: "We don't carry liability insurance" },
  { value: "self_insured", label: "We're self-insured" },
  { value: "llc_security", label: "LLC with insurance or other security" },
];

const WC_CHOICES = [
  { value: "", label: "Not entered" },
  { value: "insured", label: "We carry it for all employees" },
  { value: "exempt_no_employees", label: "No employees: exempt" },
];

/**
 * What every home improvement contract states about the business's insurance
 * (B&P 7159(e)(1)-(2)). The contract prints the statute's own statement for
 * the answer chosen here.
 */
export function InsuranceCard({ details, canManage }: { details: InsuranceDetails; canManage: boolean }) {
  const [state, action, pending] = useActionState(saveInsurance, initial);
  const [cgl, setCgl] = useState(details.cglStatus);
  const named = cgl === "insured" || cgl === "llc_security";
  return (
    <section className="rounded-panel border border-line bg-surface p-4 sm:p-6">
      <h2 className="text-sm font-semibold">Insurance</h2>
      <p className="mt-1 text-sm text-ink-muted">California home improvement contracts must say whether you carry liability and workers&apos; compensation insurance. Answer to match your CSLB record.</p>
      <form action={action} className="mt-4">
        <fieldset disabled={!canManage || pending} className="space-y-4 disabled:opacity-60">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Liability insurance (CGL)">
              <SelectField name="cglStatus" label="Liability insurance (CGL)" value={cgl} onChange={setCgl} choices={CGL_CHOICES} />
            </Field>
            <Field label="Workers' compensation">
              <SelectField name="wcStatus" label="Workers' compensation" defaultValue={details.wcStatus} choices={WC_CHOICES} />
            </Field>
            {named ? (
              <>
                <Field label={cgl === "llc_security" ? "Insurance company, trust company or bank" : "Insurance company"}>
                  <TextInput name="cglInsurer" defaultValue={details.cglInsurer} maxLength={120} />
                </Field>
                <Field label="Its phone number" hint="Customers are told to call it to check your coverage.">
                  <TextInput name="cglInsurerPhone" type="tel" inputMode="tel" defaultValue={details.cglInsurerPhone} maxLength={40} />
                </Field>
              </>
            ) : null}
          </div>
          <button type="submit" className="tap-target inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-brand px-5 text-sm font-semibold text-on-brand">
            {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Save insurance
          </button>
        </fieldset>
      </form>
      <FormMessage error={state.error} notice={state.notice} />
    </section>
  );
}
