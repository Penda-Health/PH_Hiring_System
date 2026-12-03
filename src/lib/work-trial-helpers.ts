import { Branch, Candidate, WorkTrial } from "@/types";

export type WorkTrialDisplayStatus = "Awaiting Arrival" | "Awaiting Score" | "Complete";

function todayLocalIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The trial day is over (its date is before today), so feedback is due. */
export function isFeedbackDue(trial: WorkTrial): boolean {
  return Boolean(trial.date) && trial.date.slice(0, 10) < todayLocalIso();
}

export function getDisplayStatus(trial: WorkTrial): WorkTrialDisplayStatus {
  if (trial.total !== null) return "Complete";
  // Once the trial date has passed, an unmarked arrival is no longer
  // "awaiting arrival": the day happened and the BM owes feedback.
  if (trial.arrivalMarked === null && !isFeedbackDue(trial)) return "Awaiting Arrival";
  return "Awaiting Score";
}

/**
 * Why an Awaiting Score trial is still waiting, so cards can be shaded:
 *   arrival-unconfirmed: the day passed and nobody marked arrival either way
 *   score-pending:       the candidate arrived; scores not in yet
 *   no-show:             marked as not arrived; needs reviewing and closing
 */
export type FeedbackState = "arrival-unconfirmed" | "score-pending" | "no-show";

export function getFeedbackState(trial: WorkTrial): FeedbackState | null {
  if (getDisplayStatus(trial) !== "Awaiting Score") return null;
  if (trial.arrivalMarked === null) return "arrival-unconfirmed";
  if (trial.arrivalMarked === false) return "no-show";
  return "score-pending";
}


export function getCandidateForTrial(trial: WorkTrial, candidates: Candidate[]) {
  return candidates.find((c) => c.id === trial.candidateId);
}

export function getBranchForTrial(trial: WorkTrial, branches: Branch[]) {
  return branches.find((b) => b.id === trial.branchId);
}

// Weights: Culture 40%, Patient Experience 40%, Technical 20%
// Patient Experience carries more weight as the most trainable quality.
// Culture and Technical both have a 6/10 auto-fail gate (see below).
export function computeWeightedTotal(scores: {
  technical: number;
  patient: number;
  culture: number;
  safety?: number;
}): number {
  const total = scores.culture * 0.4 + scores.patient * 0.4 + scores.technical * 0.2;
  return Math.round(total * 10) / 10;
}

export const PASS_THRESHOLD = 65;

// Scores at or below this value (out of 100) trigger an automatic fail,
// regardless of the weighted total. 61 = anything 6/10 or below auto-fails.
export const CULTURE_AUTO_FAIL_BELOW = 61;
export const TECHNICAL_AUTO_FAIL_BELOW = 61;

// Minimum length (trimmed) required for every free-text field on the BM
// feedback form: the per-category observations (commentCulture,
// commentPatient, commentTechnical) and the qualitative feedback fields
// (strengths, areasOfDevelopment, overallRecommendation). Lowered from 250
// to 150 — 250 was pushing some BMs/Incharges toward padding rather than
// writing sharper, shorter notes.
export const WRITTEN_ASSESSMENT_MIN_LENGTH = 150;

// When a physical/PDF form was uploaded instead of filled out online, the
// six detailed WRITTEN_ASSESSMENT_MIN_LENGTH fields are skipped in favor of
// a single, shorter Overall Recommendation — still required, just not held
// to the same bar as a full digital write-up.
export const UPLOADED_RECOMMENDATION_MIN_LENGTH = 100;

export function isCultureAutoFail(cultureScore: number): boolean {
  return cultureScore < CULTURE_AUTO_FAIL_BELOW;
}

export function isTechnicalAutoFail(technicalScore: number): boolean {
  return technicalScore < TECHNICAL_AUTO_FAIL_BELOW;
}

export function computePassFail(
  scores: { technical: number; patient: number; culture: number }
): "Pass" | "Fail" {
  if (isCultureAutoFail(scores.culture)) return "Fail";
  if (isTechnicalAutoFail(scores.technical)) return "Fail";
  const total = computeWeightedTotal(scores);
  return total >= PASS_THRESHOLD ? "Pass" : "Fail";
}
