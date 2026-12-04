"use client";

import { recordCancellationAction, refundAllPaymentsAction, type CancellationActionState } from "@/app/jobs/[jobId]/cancellation-actions";
import { CONTRACT_TYPES, defaultContractType, type ContractType } from "@/lib/ca-home-improvement";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  LoaderCircle,
  MessageSquare,
  PenLine,
  RefreshCw,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

import {
  completeContractDetails,
  generateChangeOrder,
  generateContract,
  rebuildContractPdf,
  sendSigningLink,
  signForBusiness,
  type ContractState,
} from "@/app/jobs/[jobId]/contract-actions";
import { JobChangeOrders } from "@/components/job-change-orders";
import { PdfViewer } from "@/components/pdf-viewer";
import { SignaturePad } from "@/components/signature-pad";
import { FormMessage } from "@/components/ui/field";
import { CONTRACT_ANCHOR, revealContract } from "@/lib/contract-anchor";
import { formatForDisplay } from "@/lib/phone-format";
import type { JobChangeOrders as JobChangeOrdersData } from "@/lib/change-orders-server";
import type { JobContract as JobContractRecord } from "@/lib/job-data";
import type { StockOption } from "@/lib/job-line-data";
import { formatCents } from "@/lib/job-lines";

/**
 * The contract for this job.
 *
 * Generating and sending are separate, and stay separate. A contract that goes
 * out the moment it is generated is a contract nobody read, and the scope
 * paragraph is the part most worth reading.
 *
 * What "read" means changed. It used to open the filled template as preformatted
 * text, which is a developer's view of a contract — fine for checking a
 * placeholder was substituted, no use at all as the thing somebody is asked to
 * sign, and nothing like what the customer receives. Now it opens the document.
 *
 * The text is still reachable, one tap further in, because a screen reader gets
 * far more out of the words than out of a canvas, and because somebody checking
 * for a stray {{placeholder}} wants to search rather than squint.
 */

const initialState: ContractState = { error: "" };

function GenerateButton({ existing }: { existing: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="tap-target inline-flex items-center gap-2 rounded-control border border-line px-4 text-sm font-semibold disabled:opacity-60"
    >
      {pending ? (
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <FileText className="h-4 w-4" aria-hidden />
      )}
      {pending ? "Writing" : existing ? "Generate another draft" : "Generate contract"}
    </button>
  );
}

function ChangeOrderButton({ again }: { again: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="tap-target mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-on-brand disabled:opacity-60 sm:w-auto"
    >
      {pending ? (
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <FileText className="h-4 w-4" aria-hidden />
      )}
      {pending ? "Writing" : again ? "Generate a new change order" : "Generate change order"}
    </button>
  );
}

/** What has been written on the job since the customer last signed. */
export type AgreementChangeSummary = {
  /** Something on the job has been signed. */
  signed: boolean;
  /** Lines written after the newest signed contract or change order was drawn up. */
  addedCount: number;
  addedCents: number;
  /** An unsigned change order newer than all of them is waiting to be signed. */
  waiting: boolean;
  /** The newest contract is unsigned and older than some of the lines. */
  behind: boolean;
};

function ConfirmSendButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="tap-target inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-60"
    >
      {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <MessageSquare className="h-4 w-4" aria-hidden />}
      {pending ? "Sending…" : "Confirm and text it"}
    </button>
  );
}

/**
 * What is about to be sent, before it is.
 *
 * A text to a customer cannot be taken back, so the button that used to send
 * on the first tap now shows who it goes to, the message word for word, what
 * they are agreeing to have done, and the money — and sends on the second.
 */
function ApprovalPreview({
  contract,
  customerPhone,
  jobNumber,
  send,
  onCancel,
}: {
  contract: JobContractRecord;
  customerPhone: string;
  jobNumber: string;
  send: (formData: FormData) => void;
  onCancel: () => void;
}) {
  const summary = contract.summary;
  const scope = contract.scope.trim();
  const rows: [string, string][] = summary
    ? [
        ["Total", formatCents(summary.totalCents)],
        ...(summary.paidCents > 0 ? ([["Diagnostic fee already paid", `−${formatCents(summary.paidCents)}`]] as [string, string][]) : []),
        ...(summary.dueBeforeWorkCents > 0
          ? ([["Diagnostic fee due before work", formatCents(summary.dueBeforeWorkCents)]] as [string, string][])
          : []),
        ["Left to pay", formatCents(summary.balanceCents)],
      ]
    : [];

  return (
    <div className="rounded-control border border-brand/30 bg-brand/[0.05] p-3" role="group" aria-label="Before you send">
      <p className="text-sm font-semibold">Before you send</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-ink-muted">To</dt>
        <dd className="min-w-0 break-words font-semibold">
          {customerPhone ? formatForDisplay(customerPhone) : "No mobile number on file"} · by text
        </dd>
      </dl>
      <p className="mt-2 text-xs font-semibold text-ink-muted">The message</p>
      <p className="mt-1 break-words rounded-control bg-white/[0.04] p-2 text-sm leading-6">{contract.messagePreview}</p>
      {scope ? (
        <>
          <p className="mt-2 text-xs font-semibold text-ink-muted">What they are agreeing to</p>
          <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm leading-6 text-ink-muted">{scope}</p>
        </>
      ) : null}
      {rows.length > 0 ? (
        <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="shrink-0 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-xs text-ink-muted">The price is in the contract itself.</p>
      )}
      <form action={send} className="mt-3 flex gap-2">
        <input type="hidden" name="contractId" value={contract.id} />
        <input type="hidden" name="jobNumber" value={jobNumber} />
        <ConfirmSendButton />
        <button
          type="button"
          onClick={onCancel}
          className="tap-target inline-flex min-h-12 items-center justify-center rounded-control border border-line px-4 text-sm font-semibold"
        >
          Cancel
        </button>
      </form>
    </div>
  );
}

function MissingContractDetails({ contract }: { contract: JobContractRecord }) {
  const [state, save, pending] = useActionState(completeContractDetails, initialState);
  const router = useRouter();
  const pathname = usePathname();
  // Saving makes a new draft. On this contract's own page, go to that draft:
  // the page is bound to the id in its address, so it would otherwise keep
  // showing the incomplete one it replaced.
  useEffect(() => {
    const next = state.contractId;
    const here = `/contract/${contract.id}`;
    if (next && next !== contract.id && pathname?.includes(here)) {
      router.replace(pathname.replace(here, `/contract/${next}`));
    }
  }, [state.contractId, contract.id, pathname, router]);
  return (
    <form action={save} className="space-y-3 rounded-control border border-line p-3">
      <input type="hidden" name="contractId" value={contract.id} />
      <p className="text-sm font-semibold">Complete contract details</p>
      <p className="text-xs text-ink-muted">These values apply to this contract only. Saving creates a new draft for review.</p>
      {contract.unfilled.map((field) => (
        <label key={field} className="block text-sm">
          <span className="mb-1 block capitalize">{field === "total" ? "Agreed total price" : field.replace(/_/g, " ")}</span>
          <textarea name={`field:${field}`} required maxLength={5000} rows={field === "scope" ? 4 : 2}
            placeholder={field === "total" || field === "deposit" ? "e.g. $180.00" : undefined}
            className="w-full rounded-control border border-line bg-surface px-3 py-2 text-base text-ink" />
        </label>
      ))}
      <button type="submit" disabled={pending} className="tap-target inline-flex min-h-12 w-full items-center justify-center rounded-control bg-brand px-4 text-sm font-bold text-on-brand disabled:opacity-60">
        {pending ? "Saving…" : "Save contract details"}
      </button>
      <FormMessage error={state.error} notice={state.notice} />
    </form>
  );
}

function SignInPersonButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-on-brand disabled:opacity-60"
    >
      {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <PenLine className="h-4 w-4" aria-hidden />}
      Sign in person
    </button>
  );
}

/** Who signed for the business, once somebody has — it happens as the contract goes out. */
function BusinessSigned({ contract }: { contract: JobContractRecord }) {
  if (!contract.businessSignedLabel) return null;
  return (
    <p className="flex items-start gap-2 text-xs text-ink-muted">
      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-positive" aria-hidden />
      <span>
        Signed for the business by {contract.businessSignedBy} · {contract.businessSignedLabel}
      </span>
    </p>
  );
}

/**
 * Getting the customer's signature: at the door, or by text.
 *
 * Both end in the same place — the one signing action, keyed by the contract's
 * token — so a signature taken on this phone and one taken from a text are
 * recorded identically. Only how the customer reached the pad differs.
 *
 * Either way the business signs first, with the signature of whoever is
 * sending it or holding out the phone, so the contract the customer sees
 * already carries it.
 */
function ContractSigning({
  contract,
  jobNumber,
  customerName,
  customerPhone,
}: {
  contract: JobContractRecord;
  jobNumber: string;
  customerName: string;
  customerPhone: string;
}) {
  const router = useRouter();
  const [inPerson, setInPerson] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [state, send] = useActionState(async (previous: ContractState, formData: FormData) => {
    const result = await sendSigningLink(previous, formData);
    if (!result.error) setPreviewing(false);
    return result;
  }, initialState);
  // The pad opens only once the business has signed.
  const [businessState, signBusiness] = useActionState(
    async (previous: ContractState, formData: FormData) => {
      const result = await signForBusiness(previous, formData);
      if (result.signedForBusiness) setInPerson(true);
      return result;
    },
    initialState,
  );
  // Once the pad opens, bring the panel's top just under the header. It is
  // compact enough that the pad, the name, the agreement, Sign contract and
  // Cancel all fit on one phone screen above the tab bar.
  const padPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!inPerson) return;
    const frame = requestAnimationFrame(() => {
      padPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [inPerson]);

  if (contract.signedLabel) {
    return (
      <div className="mt-3 space-y-2">
        <p className="flex items-start gap-2 rounded-control border border-brand/30 bg-brand/10 px-3 py-2 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span>
            Signed by <strong>{contract.signatureName}</strong> · {contract.signedLabel}
          </span>
        </p>
        <BusinessSigned contract={contract} />
      </div>
    );
  }

  const error = state.error || businessState.error;
  const needsSignature = Boolean(state.needsSignature || businessState.needsSignature);

  if (contract.unsignable) {
    return (
      <div className="mt-3 space-y-2">
        <button type="button" disabled className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line px-4 text-sm font-semibold opacity-60">
          <MessageSquare className="h-4 w-4" aria-hidden />
          Send for approval
        </button>
        <p className="text-sm text-ink-muted">{contract.unsignable}</p>
        {contract.unfilled.length > 0 ? (
          <MissingContractDetails contract={contract} />
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      {inPerson ? (
        /*
          Handed across at the door. The pad is the customer's, on this phone,
          and the page refreshes once they have signed so the signed copy is
          the one on screen.
        */
        <div ref={padPanel} className="scroll-mt-16 rounded-control border border-line p-3">
          {/* Cancel on the same line as the instruction, so the whole sheet,
              Sign contract included, fits on one phone screen. */}
          <div className="mb-1 flex items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">Hand the phone to the customer to sign.</p>
            <button
              type="button"
              onClick={() => setInPerson(false)}
              className="tap-target -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-ink-muted"
            >
              Cancel
            </button>
          </div>
          <SignaturePad
            token={contract.publicToken}
            defaultName={customerName}
            onSigned={() => router.refresh()}
            kind={contract.kind}
            compact
          />
        </div>
      ) : previewing ? (
        <ApprovalPreview
          contract={contract}
          customerPhone={customerPhone}
          jobNumber={jobNumber}
          send={send}
          onCancel={() => setPreviewing(false)}
        />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <form action={signBusiness}>
            <input type="hidden" name="contractId" value={contract.id} />
            <input type="hidden" name="jobNumber" value={jobNumber} />
            <SignInPersonButton />
          </form>
          <button
            type="button"
            onClick={() => setPreviewing(true)}
            className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line px-4 text-sm font-semibold"
          >
            <MessageSquare className="h-4 w-4" aria-hidden />
            {contract.sentLabel || state.notice ? "Send again" : "Send for approval"}
          </button>
        </div>
      )}

      <BusinessSigned contract={contract} />
      {contract.sentLabel && !state.notice ? (
        <p className="text-xs text-ink-faint">Signing link texted {contract.sentLabel}.</p>
      ) : null}
      {state.notice ? <p className="text-sm text-brand">{state.notice}</p> : null}
      {error ? <p className="text-sm text-critical">{error}</p> : null}
      {needsSignature ? (
        <Link
          href="/settings/contract#signature"
          className="tap-target inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand"
        >
          <PenLine className="h-4 w-4" aria-hidden />
          Add your signature
        </Link>
      ) : null}
    </div>
  );
}

/** Where the newest contract stands, in the one line the folded section shows. */
function contractStatus(contract: JobContractRecord): string {
  const order = contract.kind === "change_order";
  if (contract.status === "cancelled") return `Cancelled by the customer · ${contract.rightToCancel?.cancelledLabel ?? ""}`;
  if (contract.signedLabel) {
    return `${order ? "Change order signed" : "Signed"} by ${contract.signatureName} · ${contract.signedLabel}`;
  }
  const draft = order ? "Change order" : "Draft";
  if (contract.unfilled.length > 0) {
    const count = contract.unfilled.length;
    return `${draft} · ${count} ${count === 1 ? "blank" : "blanks"} left to fill in`;
  }
  if (contract.sentLabel) return `${order ? "Change order link" : "Signing link"} texted ${contract.sentLabel}`;
  return contract.document && !contract.unsignable ? `${draft} · ready to sign` : `${draft} · ${contract.createdLabel}`;
}

/** What a row calls its contract: signed, the one to sign, or one a newer draft replaced. */
function rowTitle(contract: JobContractRecord, current: boolean): string {
  const order = contract.kind === "change_order";
  // Signed first: an agreement signed before a newer draft existed is still
  // the signed contract, not a superseded draft.
  if (contract.signedLabel) return order ? "Signed change order" : "Signed contract";
  if (current) return order ? "Change order" : "Draft";
  return order ? "Superseded change order" : "Superseded draft";
}

/** One draft, with its document behind the row that names it. */
function ContractRow({
  contract,
  jobNumber,
  customerName,
  customerPhone,
  current,
  open,
  onToggle,
  standalone = false,
}: {
  contract: JobContractRecord;
  jobNumber: string;
  customerName: string;
  customerPhone: string;
  /** The newest draft. The others are labelled as superseded. */
  current: boolean;
  open: boolean;
  onToggle: () => void;
  /** On the contract's own page: the document first, then sending and signing. */
  standalone?: boolean;
}) {
  const [state, rebuild, rebuilding] = useActionState(rebuildContractPdf, initialState);
  const [showText, setShowText] = useState(false);
  const signingBlock = (
    <>
      {current ? (
        <div className="border-t border-line px-3 pb-3">
          <ContractSigning
            contract={contract}
            jobNumber={jobNumber}
            customerName={customerName}
            customerPhone={customerPhone}
          />
          {!contract.signedLabel && !contract.unsignable ? (
            <p className="mt-2 text-xs text-ink-muted">Shows you the text before it goes.</p>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return (
    <li className="rounded-control border border-line">
      <Link
        href={`/jobs/${jobNumber}/contract/${contract.id}`}
        onClick={standalone ? (event) => { event.preventDefault(); onToggle(); } : undefined}
        className="tap-target flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold">
            {rowTitle(contract, current)} · {contract.createdLabel}
          </span>
          {contract.unfilled.length > 0 ? (
            <span className="mt-0.5 block text-xs text-caution">
              {contract.unfilled.length} {contract.unfilled.length === 1 ? "blank" : "blanks"} left
              to fill in
            </span>
          ) : (
            <span className="mt-0.5 block text-xs text-ink-faint">
              {contract.signedLabel
                ? `Signed by ${contract.signatureName}`
                : !current
                  ? "Can no longer be signed"
                  : contract.document
                    ? "Ready to sign"
                    : "Complete"}
            </span>
          )}
        </span>
        {standalone ? null : <span className="shrink-0 text-xs font-semibold text-brand">Open</span>}
      </Link>

      {standalone ? null : signingBlock}

      {open ? (
        <div className="border-t border-line p-3">
          {contract.document ? (
            <>
              <PdfViewer url={contract.document.url} fileName={contract.document.fileName} />

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {/*
                  A plain download rather than a share sheet: `download` with a
                  filename behaves the same on a desktop, an Android phone and an
                  iPhone, and on iOS it hands the file to the share sheet anyway,
                  which is where somebody emails it from.
                */}
                <a
                  href={contract.document.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap-target inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-on-brand"
                >
                  <FileText className="h-4 w-4" aria-hidden />
                  View PDF
                </a>

                <button
                  type="button"
                  onClick={() => setShowText((value) => !value)}
                  aria-expanded={showText}
                  className="tap-target inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-line px-4 text-sm font-semibold"
                >
                  {showText ? "Hide text version" : "Text version"}
                </button>
              </div>
            </>
          ) : (
            /*
              A contract drafted before documents existed, or one whose render
              failed. The words are safe either way — they were frozen when the
              draft was written — so this lays them out again rather than
              redrafting anything.
            */
            <form action={rebuild} className="rounded-control border border-line bg-surface p-4">
              <p className="text-sm leading-6 text-ink-muted">
                This draft has no PDF yet. Building one lays out the text below exactly as it
                stands — nothing is rewritten.
              </p>
              <input type="hidden" name="contractId" value={contract.id} />
              <input type="hidden" name="jobNumber" value={jobNumber} />
              <button
                type="submit"
                disabled={rebuilding}
                className="tap-target mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-on-brand disabled:opacity-60"
              >
                {rebuilding ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden />
                )}
                {rebuilding ? "Building…" : "Build the PDF"}
              </button>
              {state.error ? <p className="mt-2 text-sm text-critical">{state.error}</p> : null}
            </form>
          )}

          {showText || !contract.document ? (
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-control bg-sunken px-3 py-3 text-xs leading-6 text-ink-muted">
              {contract.body}
            </pre>
          ) : null}
        </div>
      ) : null}
      {standalone ? signingBlock : null}
    </li>
  );
}

/**
 * One contract on its own page, like an invoice: the document with zoom and
 * View PDF, then sending it for signing or signing in person.
 */
export function ContractPage({
  contract,
  jobNumber,
  customerName,
  customerPhone,
  current,
}: {
  contract: JobContractRecord;
  jobNumber: string;
  customerName: string;
  customerPhone: string;
  current: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <ul className="rounded-panel border border-line bg-surface p-2 sm:p-3">
      <ContractRow
        contract={contract}
        jobNumber={jobNumber}
        customerName={customerName}
        customerPhone={customerPhone}
        current={current}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        standalone
      />
    </ul>
  );
}

/**
 * What kind of contract this is, asked before it is drawn up. A home
 * improvement contract (the default for residential work) carries
 * California's notices, and the buyer's age decides whether they get three or
 * five business days to cancel; work agreed at the business's own place of
 * business carries no right to cancel.
 */
function ContractTypeFields({ customerType, scheduledDate }: { customerType: string; scheduledDate: string }) {
  const [type, setType] = useState<ContractType>(defaultContractType(customerType));
  const chosen = CONTRACT_TYPES.find((entry) => entry.value === type);
  return (
    <div className="mb-3 space-y-3">
      <label className="block text-sm font-medium">
        Contract type
        <select
          name="contractType"
          value={type}
          onChange={(event) => setType(event.target.value as ContractType)}
          className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base"
        >
          {CONTRACT_TYPES.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
        {chosen ? <span className="mt-1 block text-sm font-normal text-ink-muted">{chosen.describes}</span> : null}
      </label>
      {type === "home_improvement" ? (
        <>
          <fieldset>
            <legend className="text-sm font-medium">Is the customer 65 or older?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                { value: "no", label: "No · 3 days to cancel" },
                { value: "yes", label: "Yes · 5 days to cancel" },
              ].map((option) => (
                <label key={option.value} className="tap-target flex min-h-12 items-center gap-2 rounded-control border border-line px-3 text-sm">
                  <input type="radio" name="seniorBuyer" value={option.value} required className="h-4 w-4" />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="tap-target flex min-h-12 items-center gap-2 text-sm">
            <input type="checkbox" name="negotiatedAtBusiness" className="h-4 w-4" />
            Agreed at our own place of business (no right to cancel)
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Will a subcontractor be used?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                { value: "no", label: "No" },
                { value: "yes", label: "Yes" },
              ].map((option) => (
                <label key={option.value} className="tap-target flex min-h-12 items-center gap-2 rounded-control border border-line px-3 text-sm">
                  <input type="radio" name="subcontractors" value={option.value} required className="h-4 w-4" />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Approximate start date
              <input
                type="date"
                name="startDate"
                required
                defaultValue={scheduledDate}
                className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base"
              />
            </label>
            <label className="block text-sm font-medium">
              Approximate completion date
              <input type="date" name="completionDate" required className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base" />
            </label>
          </div>
        </>
      ) : null}
    </div>
  );
}

const cancellationInitial: CancellationActionState = { error: "" };

/**
 * A signed home improvement contract's right to cancel, on the job: while the
 * customer may still cancel, no work and no payments; a cancellation the
 * customer sent by email, mail or in person is recorded here; after one, the
 * 10-day refund deadline and "Refund all payments".
 */
function RightToCancelPanel({ jobNumber, contract }: { jobNumber: string; contract: JobContractRecord | undefined }) {
  const [recordState, record, recording] = useActionState(recordCancellationAction, cancellationInitial);
  const [refundState, refund, refunding] = useActionState(refundAllPaymentsAction, cancellationInitial);
  const right = contract?.rightToCancel;
  if (!contract || !right) return null;

  if (contract.status === "cancelled") {
    return (
      <div className={`mt-3 rounded-control border p-4 ${right.refundsCompleted ? "border-line" : "border-critical/40 bg-critical/5"}`}>
        <p className="text-sm font-semibold">Customer cancelled on {right.cancelledLabel}</p>
        {right.note ? <p className="mt-1 text-sm text-ink-muted">They wrote: “{right.note}”</p> : null}
        {right.refundsCompleted ? (
          <p className="mt-1 text-sm text-ink-muted">Everything they paid has been refunded.</p>
        ) : (
          <>
            <p className={`mt-1 text-sm ${right.refundOverdue ? "font-semibold text-critical" : "text-ink-muted"}`}>
              {right.refundOverdue ? "Overdue: " : ""}California law requires returning everything they paid by {right.refundDueLabel}. Don&apos;t start or continue the work.
            </p>
            <form action={refund} className="mt-3">
              <input type="hidden" name="jobNumber" value={jobNumber} />
              <button
                type="submit"
                disabled={refunding}
                className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-60 sm:w-auto"
              >
                {refunding ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
                Refund all payments
              </button>
              <p className="mt-2 text-sm text-ink-muted">Card and bank payments go back through Stripe. Cash and checks are marked returned; hand them back.</p>
            </form>
          </>
        )}
        <FormMessage error={refundState.error} notice={refundState.notice} />
      </div>
    );
  }

  if (!right.open) return null;
  return (
    <div className="mt-3 rounded-control border border-caution/40 bg-caution-bg p-4">
      <p className="text-sm font-semibold">The customer can cancel until midnight on {right.lastDayLabel || "the end of their cancellation period"}</p>
      <p className="mt-1 text-sm text-ink-muted">Don&apos;t start the work or take payments until then. Pay links and the deposit request wait and go out once it ends.</p>
      <details className="mt-3">
        <summary className="tap-target flex min-h-11 cursor-pointer items-center text-sm font-semibold">They cancelled by email, mail or in person</summary>
        <form action={record} className="mt-2 space-y-3">
          <input type="hidden" name="jobNumber" value={jobNumber} />
          <input type="hidden" name="contractId" value={contract.id} />
          <label className="block text-sm font-medium">
            How it arrived
            <select name="channel" defaultValue="email" className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base">
              <option value="email">Email</option>
              <option value="mail">Mail</option>
              <option value="fax">Fax</option>
              <option value="in_person">Handed over in person</option>
              <option value="other">Other written notice</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Date received
            <input type="date" name="receivedOn" required className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base" />
          </label>
          <label className="block text-sm font-medium">
            Note (optional)
            <input name="note" maxLength={1000} className="mt-1 block min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base" />
          </label>
          <button
            type="submit"
            disabled={recording}
            className="tap-target inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-critical px-4 text-sm font-semibold text-critical disabled:opacity-60 sm:w-auto"
          >
            {recording ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Record the cancellation
          </button>
        </form>
      </details>
      <FormMessage error={recordState.error} notice={recordState.notice} />
    </div>
  );
}

export function JobContract({
  jobNumber,
  contracts,
  customerType = "residential",
  scheduledDate = "",
  customerName = "",
  customerPhone = "",
  customerEmail = "",
  changes,
  changeOrders = null,
  stock = [],
}: {
  jobNumber: string;
  contracts: JobContractRecord[];
  /** The job's change orders and the contract total, when the person is signed in. */
  changeOrders?: (JobChangeOrdersData & { canSetPrices: boolean }) | null;
  /** The business's stock, for picking change order materials. */
  stock?: StockOption[];
  /** Pre-fills the name on the signing pad. The customer can correct it. */
  customerName?: string;
  /** Where the signing link is texted, shown before it is. */
  customerPhone?: string;
  /** Where a change order's signing link can be emailed. */
  customerEmail?: string;
  /** What has been written on the job since the customer last signed. */
  changes?: AgreementChangeSummary;
  /** "residential" or "commercial": residential work defaults to a home improvement contract. */
  customerType?: string;
  /** "2026-12-15": the start date a home improvement contract proposes. */
  scheduledDate?: string;
}) {
  const [state, action] = useActionState(generateContract, initialState);
  const [orderState, orderAction] = useActionState(generateChangeOrder, initialState);
  // Keep the document preview optional while signing actions stay visible.
  const [open, setOpen] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const drafts = useRef<HTMLDetailsElement>(null);

  // Arriving already pointed here — a new tab, the back button, a link from
  // another page — the section is still folded away. Open it and go to it.
  useEffect(() => {
    if (window.location.hash !== `#${CONTRACT_ANCHOR}`) return;
    revealContract();
    section.current?.scrollIntoView({ block: "start" });
  }, []);

  // A draft just written is the next thing to read and send, so the list
  // opens onto it rather than leaving it folded under a status line.
  useEffect(() => {
    if (state.contractId && drafts.current) drafts.current.open = true;
  }, [state.contractId]);
  useEffect(() => {
    if (orderState.contractId && drafts.current) drafts.current.open = true;
  }, [orderState.contractId]);

  const generate = (
    <form action={action}>
      <input type="hidden" name="jobNumber" value={jobNumber} />
      <ContractTypeFields customerType={customerType} scheduledDate={scheduledDate} />
      <GenerateButton existing={contracts.length > 0} />
    </form>
  );
  const message =
    state.error || state.notice ? (
      <div className="mt-3">
        <FormMessage error={state.error} notice={state.notice} />
      </div>
    ) : null;

  const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

  /*
   * Work written on the job after the customer signed.
   *
   * A signed contract is amended in writing, not edited, so the additions go on
   * a change order: a document of their own, signed the same way. Shown above
   * the folded drafts, because it is the one thing on the card that needs doing.
   */
  const asking = Boolean(changes?.signed && changes.addedCount > 0 && !changes.waiting);
  const changeOrder =
    asking && changes ? (
      <div className="mt-3 rounded-control border border-caution/30 bg-caution-bg p-4">
        <h3 className="text-sm font-semibold">Added since the customer signed</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          {items(changes.addedCount)} · {formatCents(changes.addedCents)}.{" "}
          {changes.behind
            ? "The change order waiting to be signed does not include all of them. A new one replaces it."
            : "The signed contract stays as it was signed. The additions go on a change order for the customer to sign."}
        </p>
        <form action={orderAction}>
          <input type="hidden" name="jobNumber" value={jobNumber} />
          <ChangeOrderButton again={changes.behind} />
        </form>
        {orderState.error || orderState.notice ? (
          <div className="mt-3">
            <FormMessage error={orderState.error} notice={orderState.notice} />
          </div>
        ) : null}
      </div>
    ) : changes?.waiting ? (
      <p className="mt-2 text-sm leading-6 text-ink-muted">
        A change order for the {items(changes.addedCount)} added since they signed (
        {formatCents(changes.addedCents)}) is waiting to be signed.
      </p>
    ) : !changes?.signed && changes?.behind ? (
      <div className="mt-3 rounded-control border border-caution/30 bg-caution-bg p-4">
        <p className="text-sm leading-6 text-ink-muted">
          Items were added after this draft was made, so it does not include them. Generate another draft
          before it is signed.
        </p>
        <div className="mt-3">{generate}</div>
        {message}
      </div>
    ) : null;

  return (
    <section id={CONTRACT_ANCHOR} ref={section} className="scroll-mt-24">
      {/* The first contract is generated from here, there being no drafts
          yet to keep the button with. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Contract</h2>
        {contracts.length === 0 ? generate : null}
      </div>

      {/* After a change order is written the request above gives way to it,
          so what the action said is kept on screen here instead. */}
      {!asking && orderState.notice ? (
        <div className="mt-3">
          <FormMessage error="" notice={orderState.notice} />
        </div>
      ) : null}
      {changeOrder}

      <RightToCancelPanel jobNumber={jobNumber} contract={contracts.find((entry) => entry.kind === "agreement" && entry.rightToCancel && entry.signedAt)} />

      {/*
        Folded by default, like Job details and History. On most visits the
        contract is settled, signed or already out, and its drafts are the
        longest thing on the page; the line it folds to says where it stands.
        A `<details>` so it opens before any JavaScript has arrived.
      */}
      {contracts.length === 0 ? (
        message
      ) : (
        <details ref={drafts} className="group mt-2">
          <summary className="tap-target flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm text-ink-muted [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">{contractStatus(contracts[0])}</span>
            <ChevronDown className="h-4 w-4 shrink-0 transition group-open:rotate-180" aria-hidden />
          </summary>

          {/* Another draft is made from among the drafts, folded away with
              them. On the title row it showed on every visit to the job,
              however settled the contract was. */}
          <div className="mt-2">{generate}</div>
          {message}

          <ul className="mt-3 space-y-2">
            {contracts.map((contract, index) => (
              <ContractRow
                key={contract.id}
                contract={contract}
                jobNumber={jobNumber}
                customerName={customerName}
                customerPhone={customerPhone}
                current={index === 0}
                open={open === contract.id}
                onToggle={() => setOpen(open === contract.id ? null : contract.id)}
              />
            ))}
          </ul>
        </details>
      )}

      {/* Optional: a job whose contract never changes sees only the button. */}
      {changeOrders ? <JobChangeOrders data={changeOrders} stock={stock} hasPhone={Boolean(customerPhone)} hasEmail={Boolean(customerEmail)} /> : null}
    </section>
  );
}
