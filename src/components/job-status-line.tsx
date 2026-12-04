import { CircleAlert, CircleCheck, Clock } from "lucide-react";

import { ruleById } from "@/lib/compliance/rules";
import type { StatusItem } from "@/lib/job-compliance-status";

/**
 * What the job needs next, in a line or two, with the reason behind each one
 * folded under "Why?" (compliance spec §33). Nothing shows when nothing is
 * needed and nothing has been signed yet.
 */
export function JobStatusLine({ items }: { items: StatusItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-label="What this job needs" className="mb-3 rounded-panel border border-line bg-surface p-4 sm:p-5">
      <ul className="space-y-2">
        {items.map((item) => {
          const Icon = item.tone === "good" ? CircleCheck : item.tone === "waiting" ? Clock : CircleAlert;
          const color = item.tone === "good" ? "text-positive" : item.tone === "waiting" ? "text-caution" : "text-critical";
          const rule = item.ruleId ? ruleById(item.ruleId) : undefined;
          return (
            <li key={item.label}>
              <details>
                <summary className="tap-target flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                  <Icon className={`h-4 w-4 shrink-0 ${color}`} aria-hidden />
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <span className="shrink-0 text-xs font-medium text-brand underline">Why?</span>
                </summary>
                <div className="mt-1 space-y-1 pl-6 text-sm text-ink-muted">
                  <p>{item.detail}</p>
                  {rule ? <p className="text-xs text-ink-faint">{rule.authority}</p> : null}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
