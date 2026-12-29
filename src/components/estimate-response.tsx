"use client";

import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, MessageSquareText } from "lucide-react";

import { approveEstimate, requestEstimateChanges, type EstimateResponseState } from "@/app/estimate/[token]/actions";

/**
 * Approve the estimate, or tell the business what to change.
 *
 * Approving is agreement to the price, not the contract: the page says the
 * contract comes before any work. Requesting changes sends a message, which the
 * business reads on the job; they answer with a new estimate.
 */
export function EstimateResponse({ token, businessName }: { token: string; businessName: string }) {
  const [approval, setApproval] = useState<EstimateResponseState>({});
  const [approving, startApproving] = useTransition();
  const [asking, setAsking] = useState(false);
  const [request, sendRequest, sending] = useActionState(requestEstimateChanges.bind(null, token), {} as EstimateResponseState);

  if (approval.done === "approved") {
    return (
      <p role="status" className="mt-6 flex gap-2 rounded-control border border-positive/40 bg-positive-bg/40 p-3 text-sm leading-6">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-positive" aria-hidden />
        <span>Thank you. {businessName} has your approval and will send the contract for you to sign before any work starts.</span>
      </p>
    );
  }

  if (request.done === "requested") {
    return (
      <p role="status" className="mt-6 flex gap-2 rounded-control border border-info/40 bg-info-bg/40 p-3 text-sm leading-6">
        <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-info" aria-hidden />
        <span>Your message is with {businessName}. They will send you an updated estimate.</span>
      </p>
    );
  }

  const error = approval.error || request.error;
  return (
    <div className="mt-6 space-y-3">
      {error ? (
        <p role="alert" className="rounded-control border border-critical/40 bg-critical-bg/40 p-3 text-sm leading-6">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={approving || sending}
        onClick={() => startApproving(async () => setApproval(await approveEstimate(token)))}
        className="tap-target flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 py-2 font-semibold text-on-brand disabled:opacity-60"
      >
        <CheckCircle2 className="h-5 w-5" aria-hidden />
        {approving ? "Approving…" : "Approve estimate"}
      </button>

      {asking ? (
        <form action={sendRequest} className="space-y-3 rounded-control border border-line p-3">
          <label className="block">
            <span className="text-sm font-semibold">What would you like changed?</span>
            <textarea
              name="message"
              required
              maxLength={1000}
              rows={4}
              autoFocus
              placeholder="For example: can you quote tamper-resistant outlets instead?"
              className="mt-2 w-full resize-none rounded-control border border-line bg-raised p-3 text-base leading-6 text-white outline-none placeholder:text-ink-faint focus:border-brand/70"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={sending}
              className="tap-target min-h-11 flex-1 rounded-control bg-white/10 px-4 text-sm font-semibold disabled:opacity-60"
            >
              {sending ? "Sending…" : `Send to ${businessName}`}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="tap-target min-h-11 rounded-control px-4 text-sm font-semibold text-ink-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={approving}
          onClick={() => setAsking(true)}
          className="tap-target flex min-h-12 w-full items-center justify-center gap-2 rounded-control border border-line px-5 py-2 font-semibold disabled:opacity-60"
        >
          <MessageSquareText className="h-5 w-5" aria-hidden />
          Request changes
        </button>
      )}
    </div>
  );
}
