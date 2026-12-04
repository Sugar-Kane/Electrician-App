import "server-only";

import { billingParty } from "@/lib/customer-details";
import { takeAiUse } from "@/lib/ai-allowance";
import { draftScope } from "@/lib/claude";
import { withContinuation, workItemLabel } from "@/lib/job-scope";
import { jobContinuationLine } from "@/lib/job-scope-server";
import {
  contractContentsRefusal,
  contractContentsSections,
  contractNotices,
  defaultContractType,
  homeImprovementRefusal,
  PROJECT_DESCRIPTION_HEADING,
  type CglStatus,
  type WcStatus,
} from "@/lib/ca-home-improvement";
import { contractPaymentTerms, withPaymentSchedule } from "@/lib/payment-plan";
import { loadJobPaymentPlan } from "@/lib/payment-plan-server";
import {
  contractMoney,
  fillTemplate,
  plainScope,
  serviceAddress,
  STARTER_TEMPLATE,
  type ContractFacts,
} from "@/lib/contract-template";
import { creditSource } from "@/lib/follow-up-jobs";
import { formatMoney } from "@/lib/invoice-messages";
import { unbilledLines } from "@/lib/job-billing";
import { lineTotalCents } from "@/lib/job-lines";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { asFlexibleClient, type FlexibleSupabaseClient } from "@/lib/supabase/flexible";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Draft using the authenticated caller's tenant and the same facts on every route. */
export async function draftAgreement(input: {
  supabase: FlexibleSupabaseClient;
  organizationId: string;
  userId: string;
  jobNumber: string;
  formData: FormData;
  scope?: string;
}): Promise<{ error: string; notice?: string; contractId?: string }> {
  const { supabase, organizationId, userId, jobNumber, formData } = input;
  const numeric = Number(jobNumber);
  if (!Number.isInteger(numeric) || numeric <= 0) return { error: "That job could not be found." };

  const { data: job } = await supabase
    .from("jobs")
    .select(
      `id, job_number, category, customer_description, scope_of_work, scheduled_start, diagnostic_fee_cents,
       diagnostic_paid, follow_up_of,
       customers ( first_name, last_name, company_name, bill_to, customer_type, address_line_1, city, state, postal_code ),
       properties ( address_line_1, city, state, postal_code ),
       organizations ( name, phone, timezone, base_address_line_1, base_city, base_state, base_postal_code, owner_notification_email, cgl_status, cgl_insurer, cgl_insurer_phone, wc_status, license_number ),
       invoices ( id, status, total_cents, diagnostic_credit_cents ),
       job_line_items ( kind, description, quantity, unit, unit_price_cents, invoice_id )`,
    )
    .eq("organization_id", organizationId)
    .eq("job_number", numeric)
    .maybeSingle();

  if (!job) return { error: "That job could not be found." };

  // The compliance engine: no new contract on a lapsed license (CA-LICENSE-ACTIVE).
  const { checkCompliance } = await import("@/lib/compliance/facts-server");
  const allowed = await checkCompliance("draft_contract", organizationId);
  if (allowed.refusal) return { error: allowed.refusal };

  const row = job as Record<string, unknown>;
  const customer = (row.customers ?? null) as Record<string, unknown> | null;
  const property = (row.properties ?? null) as Record<string, unknown> | null;
  const organization = (row.organizations ?? null) as Record<string, unknown> | null;
  // A voided invoice billed nothing, so it is not part of the price.
  const invoices = (Array.isArray(row.invoices) ? (row.invoices as Record<string, unknown>[]) : []).filter(
    (invoice) => invoice.status !== "void",
  );
  const lines = Array.isArray(row.job_line_items)
    ? (row.job_line_items as Record<string, unknown>[])
    : [];

  const { data: template } = await supabase
    .from("contract_templates")
    .select("body")
    .eq("organization_id", organizationId)
    .maybeSingle();

  const body = text(template?.body).trim() || STARTER_TEMPLATE;

  const timeZone = text(organization?.timezone) || "America/Los_Angeles";
  const formatDate = (iso: string) =>
    iso
      ? new Intl.DateTimeFormat("en-US", {
          timeZone,
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(new Date(iso))
      : "";

  // The party the contract is made with: the business or the person, as the customer is set.
  const customerName = billingParty(customer, null).name;

  // The job's address, or the customer's when the job was saved without one.
  const address = serviceAddress(property, customer);

  /*
   * Whose diagnostic the deposit line is about.
   *
   * A work order booked from a diagnostic has no fee of its own; the customer
   * paid it for the visit before, and it comes off this work. Without this the
   * work order's contract had no deposit line at all, and its invoice — which
   * does take the fee off — would not have matched it.
   */
  const followUpOf = text(row.follow_up_of);
  const { data: followedRow } = followUpOf
    ? await supabase
        .from("jobs")
        .select("diagnostic_paid, diagnostic_fee_cents")
        .eq("organization_id", organizationId)
        .eq("id", followUpOf)
        .maybeSingle()
    : { data: null };
  const followed = followedRow as Record<string, unknown> | null;
  /*
   * A work order that no diagnostic came before has no diagnostic fee. The
   * column holds the business's default fee on every job, so read bare it
   * put "Diagnostic fee: $180.00, due before work begins" on a quote for a
   * panel swap nobody had visited for.
   */
  // One whose fee was paid all the same — booked online as a diagnostic, then
  // made a work order — keeps it, and it still comes off.
  const noVisitFirst = text(row.category) === "work_order" && !followUpOf && row.diagnostic_paid !== true;
  const fee = creditSource(
    {
      diagnosticPaid: row.diagnostic_paid === true,
      diagnosticFeeCents: noVisitFirst ? 0 : Number(row.diagnostic_fee_cents ?? 0),
      followUpOf: followUpOf || null,
    },
    followed
      ? {
          diagnosticPaid: followed.diagnostic_paid === true,
          diagnosticFeeCents: Number(followed.diagnostic_fee_cents ?? 0),
        }
      : null,
  );

  const money = contractMoney({
    category: text(row.category),
    diagnosticFeeCents: fee.diagnosticFeeCents,
    diagnosticPaid: fee.diagnosticPaid,
    invoices: invoices.map((invoice) => ({
      totalCents: Number(invoice.total_cents ?? 0),
      diagnosticCreditCents: Number(invoice.diagnostic_credit_cents ?? 0),
    })),
    // numeric arrives as a string over PostgREST, so it is read as a number
    // before anything multiplies it.
    pricedLineCount: lines.filter(
      (line) =>
        lineTotalCents({
          quantity: Number(line.quantity ?? 0),
          unitPriceCents: Number(line.unit_price_cents ?? 0),
        }) > 0,
    ).length,
    // Lines no live invoice has billed yet. The contract covers everything on
    // the job as it stands, and anything written after the customer signs
    // goes on a change order instead.
    unbilledCents: unbilledLines(
      lines.map((line) => ({ invoiceId: text(line.invoice_id) || null, line })),
      invoices.map((invoice) => ({ id: text(invoice.id), status: text(invoice.status) })),
    ).reduce(
      (sum, { line }) =>
        sum +
        lineTotalCents({
          quantity: Number(line.quantity ?? 0),
          unitPriceCents: Number(line.unit_price_cents ?? 0),
        }),
      0,
    ),
  });
  const workType = text(row.category).replace(/_/g, " ");
  const description = text(row.customer_description);

  // Best effort. A model outage, or a business past this month's built-in AI,
  // leaves {{scope}} standing in the draft, which is visible and fixable; a
  // paragraph invented to fill the gap is neither.
  // The scope written on the job's Estimate card comes first: the
  // electrician's own words, already read. Otherwise a draft from the request
  // and the work and materials lines.
  const writtenScope = (input.scope ?? text(row.scope_of_work)).replace(/\s+/g, " ").trim();
  const aiScope = writtenScope
    ? null
    : (await takeAiUse(organizationId, "contract_scope")).ok
      ? await draftScope({
          description,
          workType,
          visitOnly: money.source === "diagnostic",
          workItems: lines.map(workItemLabel),
        })
      : null;
  // Without the AI, a plain paragraph from what the job itself says: the
  // request and the work written on it. Still a draft, read before sending.
  const baseScope =
    writtenScope ||
    aiScope ||
    plainScope({
      workType,
      description,
      workItems: lines.map((line) => text(line.description)),
      visitOnly: money.source === "diagnostic",
    }) ||
    null;
  // A follow-up says which job it continues, in front of its scope.
  const continuation = await jobContinuationLine(supabase, {
    organizationId,
    jobId: text(row.id),
    timeZone: text(organization?.timezone) || "America/Los_Angeles",
  });
  const scope = baseScope || continuation ? withContinuation(baseScope ?? "", continuation) : null;

  // The job's payment plan (deposit and installments), when it has one.
  let plan: Awaited<ReturnType<typeof loadJobPaymentPlan>>;
  try {
    plan = await loadJobPaymentPlan(supabase, { organizationId, jobId: text(row.id) });
  } catch (error) {
    // A contract drafted without its payment schedule would misstate the terms.
    console.error("contract: payment plan could not be read", error);
    return { error: "The job's payment plan could not be read, so the contract wasn't drafted. Try again." };
  }
  const planTerms = contractPaymentTerms(plan.payments, (isoDate) =>
    isoDate
      ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${isoDate}T12:00:00Z`))
      : "",
  );

  const facts: Partial<ContractFacts> = {
    business_name: text(organization?.name),
    business_phone: text(organization?.phone),
    customer_name: customerName,
    service_address: address,
    job_number: String(row.job_number ?? jobNumber),
    // A quote has no time yet, and that is not a blank to fill before it can
    // be sent: the date is agreed once the work is.
    job_date: formatDate(text(row.scheduled_start)) || "a date to be agreed",
    work_type: workType,
    total: money.totalCents > 0 ? formatMoney(money.totalCents / 100) : "",
    // "Diagnostic fee: $180.00 (already paid)" — a customer who paid when they
    // booked is not asked for it again by their own contract. Called the
    // diagnostic fee here, on the signing summary and on the invoice alike.
    // The payment plan's deposit when the job has one; otherwise the
    // diagnostic fee, as before.
    deposit:
      planTerms.depositCents > 0
        ? `${formatMoney(planTerms.depositCents / 100)}, due on signing`
        : money.depositCents > 0
        ? `${formatMoney(money.depositCents / 100)}${money.depositPaid ? " (already paid)" : ", due before work begins"}`
        : // No visit came first, so there is no fee — said, rather than left
          // as a blank that stops a quote being sent until somebody types "none".
          "None",
    scope: scope ?? "",
    today: formatDate(new Date().toISOString()),
  };

  const contractType = defaultContractType(text(customer?.customer_type));
  const seniorAnswer = formData.get("seniorBuyer");
  const seniorBuyer = seniorAnswer === "yes" ? true : seniorAnswer === "no" ? false : null;
  const planPayments = plan.payments ?? [];
  const progressPayments = planPayments
    .filter((payment) => payment.kind === "installment" && payment.due !== "on_signing")
    .map((payment) => ({ cents: payment.cents, phase: payment.phase ?? "" }));
  const planDown = planPayments
    .filter((payment) => payment.kind === "deposit" || payment.due === "on_signing")
    .reduce((sum, payment) => sum + payment.cents, 0);
  if (contractType === "home_improvement") {
    const refusal = homeImprovementRefusal({ seniorBuyer, progressPayments });
    if (refusal) return { error: refusal };
  }
  const sellerAddress = [
    text(organization?.base_address_line_1),
    [text(organization?.base_city), [text(organization?.base_state), text(organization?.base_postal_code)].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", "),
  ]
    .filter(Boolean)
    .join(", ");
  const notices = contractNotices({
    contractType,
    seniorBuyer: seniorBuyer === true,
    negotiatedAtBusiness: false,
    contractPriceCents: money.totalCents,
    downpaymentCents: planPayments.length > 0 ? planDown : money.depositCents,
    progressPayments,
    sellerName: text(organization?.name),
    sellerAddress,
  });
  if (!text(organization?.name).trim() || !sellerAddress || !text(organization?.license_number).trim()) {
    return { error: "Add your business name, address, and contractor license number in Settings → Business before drafting a contract." };
  }
  if (notices) {
    // The rest of what a home improvement contract must contain: insurance,
    // subcontractors, dates, lien release, bond and extra-work notices, and
    // the first-page cancellation contacts (src/lib/ca-home-improvement.ts).
    const dateLabel = (isoDate: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
        ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${isoDate}T12:00:00Z`))
        : "";
    const subAnswer = String(formData.get("subcontractors") ?? "");
    const cglStatus = text(organization?.cgl_status);
    const wcStatus = text(organization?.wc_status);
    const contents = {
      name: text(organization?.name),
      address: sellerAddress,
      email: text(organization?.owner_notification_email),
      phone: text(organization?.phone),
      cgl: cglStatus ? { status: cglStatus as CglStatus, insurer: text(organization?.cgl_insurer), insurerPhone: text(organization?.cgl_insurer_phone) } : null,
      wc: wcStatus ? (wcStatus as WcStatus) : null,
      subcontractors: subAnswer === "yes" ? true : subAnswer === "no" ? false : null,
      startDate: dateLabel(String(formData.get("startDate") ?? "")),
      completionDate: dateLabel(String(formData.get("completionDate") ?? "")),
    };
    const cancellable = Boolean(notices.cancellationForm);
    const refusal = contractContentsRefusal(contents, cancellable);
    if (refusal) return { error: refusal };
    notices.sections.push(...contractContentsSections(contents, cancellable));
  }

  const projectSection = `${PROJECT_DESCRIPTION_HEADING}\n\n{{scope}}`;
  const agreementBody = contractType === "home_improvement"
    ? /{{\s*scope\s*}}/.test(body)
      ? body.replace(/(?:^SCOPE OF WORK\r?\n)?{{\s*scope\s*}}/m, `\n\n${projectSection}\n\n`).trim()
      : `${projectSection}\n\n${body}`
    : body;
  const filledTemplate = fillTemplate(agreementBody, facts);
  // The payment schedule the customer is agreeing to, in the words themselves,
  // so the signing page and the PDF both show it.
  const filled = { ...filledTemplate, body: withPaymentSchedule(filledTemplate.body, planTerms.block) };

  // The job and tenant have already been verified with the caller’s client.
  const { data: created, error } = await asFlexibleClient(getSupabaseAdmin())
    .from("contracts")
    .insert({
      organization_id: organizationId,
      job_id: text(row.id),
      body: filled.body,
      // Kept alongside the filled body so the passage can be replaced later
      // without touching the terms around it. Empty when the model was not
      // reachable, which leaves {{scope}} standing in the body — visible, and
      // correctly refused by an edit rather than spliced into the wrong place.
      scope: scope ?? "",
      unfilled: filled.unfilled,
      status: "draft",
      // The same figures the words above were filled from, for the summary
      // the customer sees above them.
      total_cents: money.totalCents,
      deposit_cents: planTerms.depositCents > 0 ? planTerms.depositCents : money.depositCents,
      deposit_paid: planTerms.depositCents > 0 ? false : money.depositPaid,
      payment_schedule: planTerms.snapshot,
      contract_type: contractType,
      legal_notices: notices,
      senior_buyer: contractType === "home_improvement" ? seniorBuyer : null,
      negotiated_at_business: false,
    })
    .select("id")
    .maybeSingle();

  if (error || !created) return { error: "That contract could not be saved." };

  const contractId = text(created.id);

  // Made now rather than when somebody asks to look at it, so the document on
  // screen is the same file the customer is sent rather than a second render of
  // it. A failure here is reported and does not undo the contract: the drafted
  // text is the work, and the PDF can be rebuilt from it at any point.
  const { generateContractPdf } = await import("@/lib/pdf/contract-data");
  const document = await generateContractPdf({
    database: supabase,
    organizationId,
    contractId,
    timeZone,
    uploadedBy: userId,
  });

  const blanks = filled.unfilled.length
    ? `Draft contract created, with ${filled.unfilled.length} ${filled.unfilled.length === 1 ? "blank" : "blanks"} to fill in: ${filled.unfilled.map((key) => `{{${key}}}`).join(", ")}.`
    : "Draft contract created. Read it before you send it.";

  return {
    error: "",
    contractId,
    notice: document.error
      ? `${blanks} The PDF could not be produced — open the draft to try again.`
      : blanks,
  };
}

/** Complete a verified, unsigned agreement without replacing its statutory or price snapshot. */
export async function copyAgreementDraft(input: {
  database: FlexibleSupabaseClient;
  organizationId: string;
  jobId: string;
  sourceId: string;
  body: string;
  scope: string;
  unfilled: string[];
}): Promise<{ id: string } | { error: string }> {
  const { database, organizationId, jobId, sourceId } = input;
  const { data } = await database.from("contracts")
    .select("id, kind, status, signed_at, contractor_signed_at, signature_sent_at, total_cents, deposit_cents, deposit_paid, payment_schedule, contract_type, legal_notices, senior_buyer, negotiated_at_business")
    .eq("organization_id", organizationId).eq("job_id", jobId).eq("id", sourceId).maybeSingle();
  const source = data as Record<string, unknown> | null;
  if (!source || source.status !== "draft" || source.signed_at || source.contractor_signed_at || source.signature_sent_at) {
    return { error: "Only an unissued, unsigned draft can be completed. Reload the job." };
  }
  if (source.kind === "change_order") return { error: "Open the change order to complete its linked document." };
  if (!source.contract_type || (source.contract_type === "home_improvement" && !source.legal_notices)) {
    return { error: "This draft predates the current contract notices. Draft a replacement on the job." };
  }
  const { checkCompliance } = await import("@/lib/compliance/facts-server");
  const decision = await checkCompliance("draft_contract", organizationId);
  if (!decision.allowed) return { error: decision.refusal };
  const { data: created } = await asFlexibleClient(getSupabaseAdmin()).from("contracts").insert({
    organization_id: organizationId, job_id: jobId, kind: "agreement", status: "draft",
    body: input.body, scope: input.scope, unfilled: input.unfilled,
    total_cents: source.total_cents ?? null, deposit_cents: source.deposit_cents ?? null, deposit_paid: source.deposit_paid ?? null,
    payment_schedule: source.payment_schedule ?? null, contract_type: source.contract_type,
    legal_notices: source.legal_notices ?? null, senior_buyer: source.senior_buyer ?? null,
    negotiated_at_business: source.negotiated_at_business ?? false,
  }).select("id").maybeSingle();
  return typeof created?.id === "string" ? { id: created.id } : { error: "The completed draft could not be saved. Draft a replacement on the job." };
}
