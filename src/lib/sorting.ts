// Sort options for the Candidates, Work Trials and Reference Checks lists.
//
// "Last activity" is the most recent timestamp the app knows about for a
// record (Airtable doesn't return a last-modified time unless the table has a
// Last Modified field, and these don't). It moves when a record is created, a
// candidate changes stage, a work trial is scored or approved, or a referee
// email is sent or answered.
import { Branch, Candidate, OpenRole, ReferenceCheck, WorkTrial } from "@/types";

export interface SortOption<K extends string> {
  value: K;
  label: string;
}

function latest(...dates: (string | null | undefined)[]): string {
  let max = "";
  for (const d of dates) if (d && d > max) max = d;
  return max;
}

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
/** Newest first; records with no date go last. */
const byNewest = (a: string, b: string) => (b || "").localeCompare(a || "");
/** Oldest first; records with no date go last. */
const byOldest = (a: string, b: string) => (!a ? 1 : !b ? -1 : a.localeCompare(b));

// ── Candidates ─────────────────────────────────────────────────────────────
export type CandidateSort = "activity" | "newest" | "oldest" | "name-asc" | "name-desc" | "stage" | "branch";

export const CANDIDATE_SORTS: SortOption<CandidateSort>[] = [
  { value: "activity", label: "Last activity" },
  { value: "newest", label: "Newest added" },
  { value: "oldest", label: "Oldest added" },
  { value: "name-asc", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
  { value: "stage", label: "Stage" },
  { value: "branch", label: "Branch / location" },
];

export function sortCandidates(list: Candidate[], sort: CandidateSort, roles: OpenRole[]): Candidate[] {
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const location = (c: Candidate) => roleById.get(c.roleId ?? "")?.location ?? "";
  const cmp: Record<CandidateSort, (a: Candidate, b: Candidate) => number> = {
    activity: (a, b) => byNewest(latest(a.stageEnteredAt, a.createdAt), latest(b.stageEnteredAt, b.createdAt)),
    newest: (a, b) => byNewest(a.createdAt, b.createdAt),
    oldest: (a, b) => byOldest(a.createdAt, b.createdAt),
    "name-asc": (a, b) => byText(a.name, b.name),
    "name-desc": (a, b) => byText(b.name, a.name),
    stage: (a, b) => byText(a.stage, b.stage) || byText(a.name, b.name),
    branch: (a, b) => (!location(a) ? 1 : !location(b) ? -1 : byText(location(a), location(b))) || byText(a.name, b.name),
  };
  return [...list].sort(cmp[sort]);
}

// ── Work trials ────────────────────────────────────────────────────────────
export type WorkTrialSort =
  | "activity"
  | "date-newest"
  | "date-oldest"
  | "name-asc"
  | "name-desc"
  | "branch"
  | "score-high";

export const WORK_TRIAL_SORTS: SortOption<WorkTrialSort>[] = [
  { value: "activity", label: "Last activity" },
  { value: "date-newest", label: "Trial date: newest" },
  { value: "date-oldest", label: "Trial date: oldest" },
  { value: "name-asc", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
  { value: "branch", label: "Branch" },
  { value: "score-high", label: "Score: highest" },
];

export function sortWorkTrials(
  list: WorkTrial[],
  sort: WorkTrialSort,
  candidates: Candidate[],
  branches: Branch[]
): WorkTrial[] {
  const nameOf = new Map(candidates.map((c) => [c.id, c.name]));
  const branchOf = new Map(branches.map((b) => [b.id, b.name]));
  const name = (t: WorkTrial) => nameOf.get(t.candidateId) ?? "";
  const branch = (t: WorkTrial) => branchOf.get(t.branchId) ?? "";
  const activity = (t: WorkTrial) => latest(t.createdAt, t.formSubmittedAt, t.bmApprovedAt);
  const cmp: Record<WorkTrialSort, (a: WorkTrial, b: WorkTrial) => number> = {
    activity: (a, b) => byNewest(activity(a), activity(b)),
    "date-newest": (a, b) => byNewest(a.date, b.date),
    "date-oldest": (a, b) => byOldest(a.date, b.date),
    "name-asc": (a, b) => byText(name(a), name(b)),
    "name-desc": (a, b) => byText(name(b), name(a)),
    branch: (a, b) => (!branch(a) ? 1 : !branch(b) ? -1 : byText(branch(a), branch(b))) || byText(name(a), name(b)),
    "score-high": (a, b) => (b.total ?? -1) - (a.total ?? -1),
  };
  return [...list].sort(cmp[sort]);
}

// ── Reference checks ───────────────────────────────────────────────────────
export type ReferenceSort = "activity" | "initiated-newest" | "initiated-oldest" | "name-asc" | "name-desc" | "fewest-in";

export const REFERENCE_SORTS: SortOption<ReferenceSort>[] = [
  { value: "activity", label: "Last activity" },
  { value: "initiated-newest", label: "Initiated: newest" },
  { value: "initiated-oldest", label: "Initiated: oldest" },
  { value: "name-asc", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
  { value: "fewest-in", label: "Fewest referees in" },
];

export function sortReferenceChecks(list: ReferenceCheck[], sort: ReferenceSort, candidates: Candidate[]): ReferenceCheck[] {
  const nameOf = new Map(candidates.map((c) => [c.id, c.name]));
  const name = (r: ReferenceCheck) => nameOf.get(r.candidateId) ?? "";
  const started = (r: ReferenceCheck) => r.initiatedAt ?? r.createdAt;
  const activity = (r: ReferenceCheck) =>
    latest(r.createdAt, r.verifiedAt, r.initiatedAt, ...r.referees.flatMap((x) => [x.sendRequestedAt, x.respondedAt]));
  const inCount = (r: ReferenceCheck) => r.referees.filter((x) => x.responded).length;
  const cmp: Record<ReferenceSort, (a: ReferenceCheck, b: ReferenceCheck) => number> = {
    activity: (a, b) => byNewest(activity(a), activity(b)),
    "initiated-newest": (a, b) => byNewest(started(a), started(b)),
    "initiated-oldest": (a, b) => byOldest(started(a), started(b)),
    "name-asc": (a, b) => byText(name(a), name(b)),
    "name-desc": (a, b) => byText(name(b), name(a)),
    "fewest-in": (a, b) => inCount(a) - inCount(b) || byOldest(started(a), started(b)),
  };
  return [...list].sort(cmp[sort]);
}
