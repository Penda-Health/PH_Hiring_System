// Follow-ups that have gone quiet and need a nudge:
//
//   Work trial feedback: the trial date has passed, the candidate wasn't
//     marked a no-show, and the BM hasn't submitted the assessment.
//   Reference checks: initiated 5+ days ago and still not Ready for Offer.
//
// Only candidates still sitting at that stage count: once someone has moved
// on (offer, hired, rejected, withdrawn) there's nothing left to chase.
import { Branch, Candidate, ReferenceCheck, WorkTrial } from "@/types";

export const REFERENCE_OVERDUE_DAYS = 5;
/** Past this, an unchased item is stale data, not a live follow-up. */
const LOOKBACK_DAYS = 60;

export interface OverdueItem {
  key: string;
  label: string;
  detail: string;
  /** Whole days overdue: since the trial date, or since initiation. */
  days: number;
  href: string;
}

function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

export function findOverdueFollowUps(
  data: { workTrials: WorkTrial[]; referenceChecks: ReferenceCheck[]; candidates: Candidate[]; branches: Branch[] },
  now = new Date()
): { workTrials: OverdueItem[]; references: OverdueItem[] } {
  const today = localIso(now);
  const candidates = new Map(data.candidates.map((c) => [c.id, c]));
  const branches = new Map(data.branches.map((b) => [b.id, b.name]));
  const atStage = (candidateId: string, stage: string) => candidates.get(candidateId)?.stage === stage;

  // One row per candidate (their most recent unscored trial day): several
  // candidates have a pile of old booked-but-never-scored rows, and listing
  // each one buries the follow-up that actually matters.
  const latestByCandidate = new Map<string, OverdueItem>();
  for (const t of data.workTrials) {
    if (!t.date || !t.branchId || t.formSubmittedAt || t.passFail !== "Pending" || t.arrivalMarked === false) continue;
    const days = daysBetween(t.date, today);
    if (days < 1 || days > LOOKBACK_DAYS || !atStage(t.candidateId, "Work Trial")) continue;
    const existing = latestByCandidate.get(t.candidateId);
    if (existing && existing.days <= days) continue;
    const branch = branches.get(t.branchId) ?? "Unknown branch";
    latestByCandidate.set(t.candidateId, {
      key: t.id,
      label: candidates.get(t.candidateId)?.name ?? t.wtId,
      detail: `${t.wtId} · ${branch}${t.specialty ? ` · ${t.specialty}` : ""}${
        t.arrivalMarked === null ? " · attendance not marked" : ""
      }`,
      days,
      href: "/work-trials",
    });
  }
  const workTrials = Array.from(latestByCandidate.values());

  const references: OverdueItem[] = [];
  for (const rc of data.referenceChecks) {
    if (!rc.initiatedAt || rc.status === "Ready for Offer") continue;
    const days = daysBetween(rc.initiatedAt, today);
    if (days < REFERENCE_OVERDUE_DAYS || days > LOOKBACK_DAYS || !atStage(rc.candidateId, "Reference Check")) continue;
    const named = rc.referees.filter((r) => r.name);
    const inCount = named.filter((r) => r.responded).length;
    references.push({
      key: rc.id,
      label: candidates.get(rc.candidateId)?.name ?? rc.refId,
      detail: `${rc.refId} · ${inCount} of ${named.length} referees responded`,
      days,
      href: "/reference-checks",
    });
  }

  const byDays = (a: OverdueItem, b: OverdueItem) => b.days - a.days;
  return { workTrials: workTrials.sort(byDays), references: references.sort(byDays) };
}
