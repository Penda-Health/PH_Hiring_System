// Spots emails the Airtable automations were asked to send but never confirmed.
//
// The app sends no email itself. It stamps a "requested at" time and an
// Airtable automation sends the email, then ticks an "Email Sent" box as its
// last step. If the automation is switched off, its Gmail connection has
// dropped, or a step errors, the box stays unticked. Airtable only tells the
// automation's owner about that, so this surfaces it to everyone in the app.
import { Candidate, ReferenceCheck, Requisition } from "@/types";

/** Automations normally finish within a minute or two; allow for a slow queue. */
export const STUCK_AFTER_MINUTES = 15;
/** Older requests are history, not something to act on. */
const LOOKBACK_DAYS = 30;

export interface StuckEmail {
  key: string;
  kind: "Referee invite" | "Requisition approval";
  /** Who the email was for, e.g. "Dennis Munyi (referee for Duncan Kisilu)". */
  label: string;
  to: string;
  requestedAt: string;
  href: string;
}

export function isStuck(requestedAt: string | undefined, now: number): requestedAt is string {
  if (!requestedAt) return false;
  const t = Date.parse(requestedAt);
  if (Number.isNaN(t)) return false;
  const age = now - t;
  return age > STUCK_AFTER_MINUTES * 60_000 && age < LOOKBACK_DAYS * 86_400_000;
}

export function findStuckEmails(
  data: { referenceChecks: ReferenceCheck[]; requisitions: Requisition[]; candidates: Candidate[] },
  now = Date.now()
): StuckEmail[] {
  const names = new Map(data.candidates.map((c) => [c.id, c.name]));
  const out: StuckEmail[] = [];

  for (const rc of data.referenceChecks) {
    const who = names.get(rc.candidateId) ?? rc.refId;
    rc.referees.forEach((r, i) => {
      if (r.emailSent || r.responded || !r.email || !isStuck(r.sendRequestedAt, now)) return;
      out.push({
        key: `${rc.id}:${i + 1}`,
        kind: "Referee invite",
        label: `${r.name || `Referee ${i + 1}`} (referee for ${who}, ${rc.refId})`,
        to: r.email,
        requestedAt: r.sendRequestedAt,
        href: "/reference-checks",
      });
    });
  }

  for (const req of data.requisitions) {
    if (req.status !== "Pending Approval" || req.approvalEmailSent || !isStuck(req.approvalRequestedAt, now)) continue;
    out.push({
      key: req.id,
      kind: "Requisition approval",
      label: `${req.currentApproverName ?? "Approver"} (${req.reqId}, ${req.roleTitle})`,
      to: req.currentApproverEmail ?? "",
      requestedAt: req.approvalRequestedAt,
      href: "/requisitions",
    });
  }

  return out.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}
