/**
 * evaluate(): the one decision every enforcement point asks for. Runs each
 * rule that governs the action and returns the most restrictive decision, with
 * the next lawful step. Pure: the facts are loaded by the caller
 * (facts-server.ts), so the web app, the assistant, ChatGPT/MCP and the
 * workers all get the same answer.
 */
import { RULES, type ComplianceFacts } from "./rules.ts";
import { OUTCOMES, type ComplianceAction, type Decision, type Evaluation, type Outcome } from "./types.ts";

const rank = (outcome: Outcome) => OUTCOMES.indexOf(outcome);

export function evaluate(action: ComplianceAction, facts: ComplianceFacts): Evaluation {
  const decisions: Decision[] = [];
  for (const rule of RULES) {
    if (!rule.actions.includes(action)) continue;
    const decision = rule.check(action, facts);
    if (decision) decisions.push(decision);
  }
  let primary: Decision | null = null;
  for (const decision of decisions) {
    if (!primary || rank(decision.outcome) > rank(primary.outcome)) primary = decision;
  }
  const outcome: Outcome = primary?.outcome ?? "ALLOW";
  return { outcome, allowed: outcome === "ALLOW" || outcome === "ALLOW_WITH_INFORMATION", decisions, primary };
}

/** One line for a refusal: the reason and the next step. "" when allowed. */
export function refusalText(evaluation: Evaluation): string {
  if (evaluation.allowed || !evaluation.primary) return "";
  const { message, nextAction } = evaluation.primary;
  return nextAction ? `${message} ${nextAction}` : message;
}
