import Link from "next/link";
import { FileText } from "lucide-react";

import { jobDocumentLinks, type DocumentKind } from "@/lib/job-document-links";

/**
 * "Your documents for this job" on every customer link: the estimate, the
 * contract, the payment and the invoice that were sent, one tap each, plus the
 * way to cancel while the customer still can. Nothing shows when this is the
 * only document.
 */
export async function CustomerDocumentLinks({ kind, token, timeZone }: { kind: DocumentKind; token: string; timeZone?: string }) {
  const { links, cancelUntil, contractHref } = await jobDocumentLinks(kind, token, timeZone);
  const others = links.filter((link) => link.kind !== kind);
  if (!others.length && !(cancelUntil && kind !== "contract")) return null;
  return (
    <nav aria-label="Your documents for this job" className="mt-6 border-t border-line pt-4 text-left">
      <h2 className="text-sm font-semibold">Your documents for this job</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {others.map((link) => (
          <li key={link.kind}>
            <Link href={link.href} className="tap-target flex min-h-12 items-center gap-2 rounded-control border border-line px-4 text-sm font-semibold">
              <FileText className="h-4 w-4 shrink-0" aria-hidden />
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
      {cancelUntil && kind !== "contract" && contractHref ? (
        <p className="mt-3 text-sm text-ink-muted">
          You can cancel your contract until midnight on {cancelUntil}.{" "}
          <Link href={`${contractHref}#cancel`} className="font-semibold text-white underline">
            Cancel this contract
          </Link>
        </p>
      ) : null}
    </nav>
  );
}
