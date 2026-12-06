// Core enums

export type Segment = "IPS" | "SO";

export type Priority = "Critical" | "High" | "Medium" | "Low";

export type RoleStatus = "Open" | "Allocated" | "Filled" | "On Hold" | "Cancelled";

export type CandidateStage =
  | "First Interview"
  | "Second Interview"
  | "Panel Interview"
  | "Work Trial"
  | "Reference Check"
  | "Offer"
  | "Hired"
  | "Backup Pool"
  | "Rejected"
  | "Withdrawn";

export type InterviewStage = "First Interview" | "Second Interview" | "Panel Interview";

export type InterviewType = "In-person" | "Google Meet" | "Phone" | "WhatsApp";

export type InterviewOutcome = "Pass" | "Fail" | "Pending";

export type AttendanceStatus = "Attended" | "No-show" | "Pending";

export type WorkTrialStatus = "Scheduled" | "Awaiting Arrival" | "Awaiting Score" | "Complete";

export type GapReason =
  | "Transfer"
  | "Promotion"
  | "Voluntary Resignation"
  | "Termination"
  | "New Addition";

/** Every gap reason except "New Addition" backfills someone who left the post. */
export function isReplacementGap(reason: GapReason | undefined | null): boolean {
  return !!reason && reason !== "New Addition";
}

export type RequisitionType = "SO New Role" | "SO Replacement" | "IPS Gap";

export type RequisitionStatus =
  | "Pending Approval"
  | "Approved"
  | "Rejected"
  | "Converted to Open Role";

export type OfferOutcome = "Pending" | "Accepted" | "Declined" | "Negotiating" | "Withdrawn";

export type JoinStatus = "Pending" | "Joined" | "Did Not Join";

export type EmploymentType = "Full-time" | "Part-time" | "Contract" | "Reliever" | "Locum";

/** The 5 clinical cadres tracked by the Staffing Projections feature — see StaffingProjection. */
export type Cadre = "CC" | "Labtech" | "Nurse" | "Pharmtech" | "Clinical Officer";

// Permission tier — distinct from `jobTitle`, which is free text describing
// what the person actually does at Penda. This enum is what gates access.
export type UserRoleName = "recruitment_manager" | "recruitment_user" | "contributor" | "branch_manager";

export const USER_ROLE_LABELS: Record<UserRoleName, string> = {
  recruitment_manager: "Recruitment Manager",
  recruitment_user: "Recruitment User",
  contributor: "Contributor",
  branch_manager: "Branch Manager",
};

export type DashboardDefaultView = "dashboard" | "pipeline" | "requisitions" | "work-trials" | "offers";

export type EmailNotificationPreference = "all" | "urgent" | "none";

// Entities — mirror the 11 linked Airtable tables

export interface Branch {
  id: string;
  branchId: string;
  name: string;
  city: string;
  region: string;
  branchManager: string;
  bmEmail: string;
  bmPhone: string;
  regionalManager: string;
  capacity: number;
  active: boolean;
  workTrialActive: boolean;
  address: string;
  mapPinUrl: string;
  /** True while this branch is in the expansion phase (e.g. Kinoo, G44) — drives the Expansion Tracker's branch scoping. */
  expansionBranch?: boolean;
  /** IPS clinic vs. SO (Support Office / Telemedicine) — scopes which branches show up for a given requisition/role segment. */
  segment: Segment;
}

/** Day-of-week names matching the Airtable multipleSelects choices. */
export type WorkTrialDay =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";

/** One row in the Work Trial Specialty Config table. */
export interface SpecialtyConfig {
  id: string;
  /** Internal key, e.g. "Dental" */
  specialty: string;
  /** Label shown to candidates, e.g. "Dental" */
  displayName: string;
  /** Airtable record IDs of allowed branches */
  branchIds: string[];
  /** Which days of the week are available */
  availableDays: WorkTrialDay[];
  active: boolean;
  notes: string;
}

/**
 * The one-row App Settings table (src/app/api/settings/route.ts). More
 * app-wide config can land as additional fields here later.
 */
export interface AppSettings {
  id: string | null;
  /**
   * Exclusive cutoff (YYYY-MM-DD) — no new work-trial date on or after this
   * may be booked via /work-trial-request. `null` = no cutoff, falls back to
   * the default rolling window (see src/lib/work-trial-timing.ts).
   */
  workTrialBookingCutoffDate: string | null;
  /** Who approves IPS vs SO requisitions — `null` until first saved from /settings. */
  requisitionWorkflows: RequisitionWorkflows | null;
  /** Google Chat space incoming-webhook URL that every requisition event posts to. */
  requisitionsChatWebhookUrl: string | null;
  /** IPS collaboration space webhook — the weekly open-roles summary posts here. */
  ipsSummaryChatWebhookUrl: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** One dated recruiter comment on an open role (the weekly progress log). */
export interface RoleUpdate {
  id: string;
  roleId: string;
  comment: string;
  authorName: string;
  authorEmail?: string;
  createdAt: string;
}

export type WorkTrialRoleCategory = "General" | "Specialist";

export type RequisitionLevel =
  | "Entry"
  | "Junior"
  | "Mid"
  | "Senior"
  | "Lead"
  | "Manager"
  | "Senior Manager"
  | "Head/Director";

export type VacancyReasonType =
  | "Resignation"
  | "Termination"
  | "Internal Promotion"
  | "Retirement"
  | "Contract End"
  | "Other";

export interface Requisition {
  id: string;
  reqId: string;
  type: RequisitionType;
  roleTitle: string;
  department: string;
  segment: Segment;
  gapReason?: GapReason;
  reasonType?: VacancyReasonType;
  branchId?: string;
  employmentType?: EmploymentType;
  level?: RequisitionLevel;
  headcount: number;
  justification: string;
  salaryRangeMin?: number;
  salaryRangeMax?: number;
  urgency: Priority;
  jdAttached: boolean;
  jdUrl?: string;
  status: RequisitionStatus;
  approverChain: string[];
  currentApproverIndex: number;
  submittedBy: string;
  submittedAt: string;
  expectedStartDate?: string;
  /** IPS: how many of this role/cadre the branch has now, excluding planned exits. */
  currentHeadcount?: number;
  /** IPS: optimum staffing for this role/cadre per the labour model, over the last three months. */
  labourModelHeadcount?: number;
  context?: string;
  submitterName?: string;
  submitterEmail?: string;
  submitterRole?: string;
  source?: "internal" | "public-link";
  budgetEvaluationConfirmed?: boolean;
  /** Snapshot of the segment's workflow at submission — see src/lib/requisitions/approval.ts. */
  approvalSteps?: RequisitionApprovalStep[];
  approvalLog?: RequisitionApprovalLogEntry[];
  currentApproverName?: string;
  currentApproverEmail?: string;
  approvalRequestedAt?: string;
  approvalEmailSent?: boolean;
  /** The submitter's email came from a verified Google sign-in, not just typed in. */
  submitterGoogleVerified?: boolean;
}

/**
 * Who fills an approval step:
 * - "person": one fixed Google account (e.g. the Deputy Head of IPS).
 * - "regional_manager": the Regional Manager of the request's branch, looked
 *   up in the Settings → Regional managers directory by the branch's
 *   Regional Manager name.
 * - "branch_manager": the request's branch's BM (Branches → BM Email).
 * Branch-based types only make sense for IPS, where requests carry a branch.
 */
export type ApprovalStepApproverType = "person" | "regional_manager" | "branch_manager";

/** One approver in a requisition approval workflow. */
export interface RequisitionApprovalStep {
  /** Stable key so the Settings editor can reorder rows without remounting them. */
  id: string;
  /** What the step is, e.g. "Regional Manager" or "Deputy Head of IPS". */
  label: string;
  /** Missing = "person" (workflows saved before role-based steps existed). */
  approverType?: ApprovalStepApproverType;
  /**
   * For "person" steps, set in Settings. For branch-based steps, blank in the
   * workflow and filled in on each request's snapshot once resolved — still
   * blank there if the branch has no RM/BM email on file yet.
   */
  approverName: string;
  /** The Google account that must sign in to approve this step. */
  approverEmail: string;
  /** Requisition types this step applies to; empty/missing = every type in the segment. */
  appliesTo?: RequisitionType[];
  /**
   * This approver's job is to confirm the gap really exists (e.g. the Call
   * Centre's HRBP) — the approval page and Chat phrase their decision as
   * "Confirm gap" rather than "Approve". Mechanically it's an approval.
   */
  confirmsGap?: boolean;
  /**
   * Only for brand-new headcount: the step is left out of the chain when the
   * request replaces someone (any gap reason other than "New Addition").
   */
  newAdditionsOnly?: boolean;
}

export interface RequisitionApprovalWorkflow {
  steps: RequisitionApprovalStep[];
}

/** Settings → Regional managers: the Google account behind each RM name used on Branches. */
export interface RegionalManagerContact {
  name: string;
  email: string;
}

/**
 * The Call Centre's own approval chain (BM → HRBP → RM). It applies to any
 * requisition in the "Pigia Penda / Call Centre" department, whichever form
 * raised it; `branchId` is the call centre's Branches row, whose BM and RM
 * the branch-based steps resolve to.
 */
export interface CallCentreApprovalWorkflow extends RequisitionApprovalWorkflow {
  branchId?: string;
}

export interface RequisitionWorkflows {
  IPS: RequisitionApprovalWorkflow;
  SO: RequisitionApprovalWorkflow;
  CallCentre?: CallCentreApprovalWorkflow;
  regionalManagers?: RegionalManagerContact[];
}

export interface RequisitionApprovalLogEntry {
  stepIndex: number;
  label: string;
  approverEmail: string;
  /** "Skipped" = the requester was this step's approver, so it was passed over at submission. */
  decision: "Approved" | "Rejected" | "Skipped";
  /** Verified email of whoever actually acted — differs from approverEmail only on a manager override. */
  decidedBy: string;
  decidedAt: string;
  comment?: string;
  via: "email-link" | "in-app" | "override" | "system";
}

export interface OpenRole {
  id: string;
  roleId: string;
  title: string;
  segment: Segment;
  department: string;
  location: string;
  branchId?: string;
  /**
   * Every branch this role's headcount is linked to in Airtable — usually
   * just [branchId], but some roles are deliberately shared/split across
   * several geographically clustered branches (location reads "Multiple
   * Locations" for these; see the HC 0.5-increment feature). branchId is
   * only the *first* of these — anything scoping by branch membership
   * (e.g. the Expansion Tracker) must check branchIds, not branchId, or it
   * will miss a role whenever the branch it cares about isn't first in the
   * Airtable link order. Writable via NewOpenRoleDialog's "group role"
   * mode and via closing a group role's gap (see useRoleEditState's
   * closeGroupGap, which shrinks this list as each branch's seat is
   * carved out into its own single-branch role).
   */
  branchIds?: string[];
  priority: Priority;
  status: RoleStatus;
  hcApproved: number;
  hcFilled: number;
  recruiter: string;
  hiringManager: string;
  hiringManagerEmail?: string;
  datePosted: string;
  dateClosed?: string | null;
  employmentType?: EmploymentType;
  notes?: string;
  internalFill?: boolean;
  internalFillName?: string;
  /**
   * Set when this role was filled internally: points at the Requisition
   * raised to backfill the vacancy that internal move created elsewhere.
   * Its status (and, once converted, the resulting OpenRole's headcount)
   * is what the Expansion Tracker's "pending replacement" badge derives
   * from — see resolveReplacementStatus() in expansion-helpers.ts.
   */
  /** null clears the link (sent as-is, since the API drops empty strings). */
  replacementRequisitionId?: string | null;
  /**
   * Set on an internal fill when the seat it vacated doesn't need backfilling
   * (e.g. the post is being dropped) — resolves to "Not Needed" instead of
   * "Needs Replacement" and stops counting as a pending replacement.
   */
  replacementNotNeeded?: boolean;
  requisitionId?: string;
  requisitionSubmitterName?: string;
  requisitionSubmitterEmail?: string;
  /** Which of the 5 tracked cadres this role is, for the Staffing Projections page — blank for roles outside those 5. */
  cadre?: Cadre;
}

export interface Candidate {
  id: string;
  candId: string;
  name: string;
  phone: string;
  email: string;
  roleId?: string;
  segment?: Segment;
  department?: string;
  stage: CandidateStage;
  source: string;
  gender: "Male" | "Female" | undefined;
  employmentType: EmploymentType;
  referee1?: { name: string; email: string; phone: string };
  referee2?: { name: string; email: string; phone: string };
  workTrialStatus?: WorkTrialStatus;
  refCheckStatus?: string;
  offerStatus?: OfferOutcome;
  /** Joining tracker: "Pending" from the moment they're moved to Hired until marked Joined / Did Not Join. */
  joined?: JoinStatus;
  /** YYYY-MM-DD, captured when the candidate is moved to Hired. */
  expectedJoiningDate?: string | null;
  /** YYYY-MM-DD they actually started — set when marked Joined. */
  joinedOn?: string | null;
  /** Why a hire who'd accepted never started — required when marked Did Not Join. */
  dropOffReason?: string | null;
  stageEnteredAt: string;
  createdAt: string;
}

export interface Interview {
  id: string;
  schedId: string;
  candidateId: string;
  roleId: string;
  date: string;
  time: string;
  weekLabel: string;
  month: string;
  stage: InterviewStage;
  type: InterviewType;
  location: string;
  interviewers: string[];
  confirmed: boolean;
  reminderSent: boolean;
  attendance: AttendanceStatus;
  outcome: InterviewOutcome;
  notes?: string;
}

export interface WorkTrial {
  id: string;
  wtId: string;
  candidateId: string;
  roleId?: string;        // linked role — enables filtering by dept/function over time
  branchId: string;
  date: string;
  supervisor: string;
  createdAt?: string;     // when the trial was scheduled
  arrivalMarked: boolean | null;
  scoreTechnical: number | null;
  scorePatient: number | null;
  scoreSafety: number | null;
  scoreCulture: number | null;
  total: number | null;
  passFail: "Pass" | "Fail" | "Pending";
  formSubmittedAt: string | null;
  submittedByRole: "BM" | "Incharge" | null;
  bmApprovedAt: string | null;
  reminder12hSent: boolean;
  escalation24hSent: boolean;
  commentCulture?: string;
  commentPatient?: string;
  commentTechnical?: string;
  strengths?: string;
  areasOfDevelopment?: string;
  overallRecommendation?: string;
  // "Online" = the six detailed 250-char fields above were filled in through
  // the digital scoring flow. "Uploaded" = a paper/PDF form was uploaded
  // instead — scores are still real, but commentCulture/commentPatient/
  // commentTechnical/strengths/areasOfDevelopment are skipped in favor of a
  // single (shorter) overallRecommendation. null = not yet submitted either way.
  submissionMethod: "Online" | "Uploaded" | null;
  uploadedFormFiles?: { url: string; filename: string }[];
  roleCategory?: WorkTrialRoleCategory;
  specialty?: string;
  /** Persisted AI analysis of the scores + written feedback, null until generated (or if generation has never succeeded). */
  aiInsights: WorkTrialAiInsights | null;
  /**
   * Multi-day trials (e.g. dental): each extra day is its own WorkTrial
   * record — own supervisor link, scores and reminders — pointing back at
   * Day 1 through parentTrialId. Day 1 has no parent and dayNumber 1 (or
   * unset, for trials created before this existed). The overall result is
   * the latest day's verdict; see work-trial-days.ts.
   */
  dayNumber?: number;
  parentTrialId?: string;
  /** Set by the supervisor on the scoring form when the candidate needs another day before a final call. Cleared once the recruiter adds that day. */
  needsAnotherDay?: boolean;
}

/**
 * Shared verdict scale for the AI "intelligence and insights layer" — used by
 * both work trials and reference checks so one badge style
 * (AI_STATUS_STYLES in reference-check-helpers.ts) covers both.
 */
export type AiOverallStatus =
  | "Strong Recommend"
  | "Recommend"
  | "Recommend with Reservations"
  | "Do Not Recommend"
  | "Insufficient Data";

export interface WorkTrialAiInsights {
  overallStatus: AiOverallStatus;
  /** 2-4 sentence plain-English synthesis of the scores and written feedback, for a hiring manager deciding whether to advance the candidate. */
  summary: string;
  confidenceScore: number;
  /** Concrete positives worth calling out, grounded in the scores/comments actually given. */
  keyStrengths: string[];
  /** Concrete concerns or gaps worth a hiring manager probing further. */
  areasOfConcern: string[];
  /** Whether the written feedback lines up with the numeric scores — flags e.g. a high score paired with lukewarm-sounding comments. Blank if there's no written feedback to compare against (an Uploaded-form submission). */
  alignmentNotes: string;
  /** Questions worth asking before finalizing an offer decision. */
  suggestedFollowUps: string[];
  /** When this was generated — drives "Refresh" vs "Generate" on the review dialog. */
  generatedAt: string;
}

// The first 3 are what the current (Sept 2026) /referee redesign writes
// going forward — a simple Yes / With reservations / No scale. Everything
// after that is legacy: "Yes, without hesitation" etc. was the *previous*
// redesign's 4-option set, and "Yes, with some reservations" /
// "No, I would not recommend them" predate that one. None of the legacy
// values are ever removed from the live Airtable single-select (that would
// orphan historical data) — they just stop being offered or accepted on new
// submissions.
export type RehireAnswer =
  | "Yes"
  | "With reservations"
  | "No"
  | "Yes, without hesitation"
  | "Yes, with reservations"
  | "Unsure"
  | "Yes, with some reservations"
  | "No, I would not recommend them";

/** Overall "would you recommend hiring them" scale — step 4 of the current /referee form. Mirrors `ReferenceCheckAiInsights.overallStatus`'s own enum. */
export type RecommendHireAnswer = "Strongly Recommend" | "Recommend" | "Recommend with Reservations" | "Do Not Recommend";

export interface RefereeStatus {
  name: string;
  email: string;
  phone: string;
  emailSent: boolean;
  smsSent: boolean;
  responded: boolean;
  /** Write-only trigger field: the app bumps this to "now" whenever it wants the invite-sending automation to fire (initial send or resend) — the automation watches only this field, never emailSent/phone, so a routine edit can't accidentally resend. Never read back by the UI. */
  sendRequestedAt?: string;
  respondedAt?: string;
  relationship?: string;
  /** Derived server-side from `reportingRelationship === "Reported directly to me"` — no longer a standalone question the referee answers directly. */
  directlySupervised?: boolean;
  /** "Their reporting relationship to you" — redesigned form, step 2. */
  reportingRelationship?: "Reported directly to me" | "Reported to someone else, but I worked closely with them" | "We were peers / colleagues" | "I reported to them";
  /** The referee's own organization/employer — redesigned form, step 2. */
  refereeOrganization?: string;
  /** "How often did you interact?" — redesigned form, step 2. */
  interactionFrequency?: "Daily" | "A few times a week" | "Weekly" | "A few times a month" | "Rarely";
  durationKnown?: string;
  /** The candidate's job title, as the referee recalls it — redesigned form, step 2. */
  jobTitleRecalled?: string;
  /** Employment period the referee is speaking to, "YYYY-MM". */
  employmentFrom?: string;
  /** Absent + stillEmployed=true reads as "present". */
  employmentTo?: string;
  stillEmployed?: boolean;
  /** The candidate's main responsibilities, as the referee recalls them — redesigned form, step 2. */
  mainResponsibilities?: string;
  /** Who the candidate reported to (name/title) — redesigned form, step 2. */
  reportedTo?: string;
  /** Why the candidate left (or that they're still there) — redesigned form, step 2. */
  leavingReason?: "Still employed there" | "Resigned" | "Contract ended" | "Laid off / restructuring" | "Terminated" | "Not sure";
  /** @deprecated Pre-redesign field. Kept for historical records only. */
  techScore?: number;
  /** @deprecated Pre-redesign field. Kept for historical records only. */
  reliabilityScore?: number;
  /** "Teamwork & collaboration" 1-5 rating — E-T-C framework, step 3. */
  teamworkScore?: number;
  /** @deprecated Pre-redesign field. Kept for historical records only. */
  problemSolvingScore?: number;
  /** @deprecated Pre-redesign field. Kept for historical records only. */
  adaptabilityScore?: number;
  /** "Execution & performance" 1-5 rating — E-T-C framework, step 3. */
  executionScore?: number;
  /** Specific example backing the execution rating — step 3. */
  executionExample?: string;
  /** Specific example backing the teamwork rating — step 3. */
  teamworkExample?: string;
  /** "Communication" 1-5 rating — E-T-C framework, step 3. */
  communicationScore?: number;
  /** Specific example backing the communication rating — step 3. */
  communicationExample?: string;
  wouldRehire?: RehireAnswer;
  /** Free-text explanation backing the `wouldRehire` pill — step 2. */
  wouldRehireExplanation?: string;
  /** @deprecated Pre-redesign field. Kept for historical records; new submissions write `strengthsAndDevelopment` instead. */
  strengthExample?: string;
  /** @deprecated Pre-redesign field. Kept for historical records; new submissions write `strengthsAndDevelopment` instead. */
  developmentAreas?: string;
  /** @deprecated Previous-redesign field. Kept for historical records; new submissions write `topStrengths` + `coachingArea` instead. */
  strengthsAndDevelopment?: string;
  /** "Their three greatest strengths" — step 4. */
  topStrengths?: string;
  /** "One area where they needed coaching or support" — step 4. */
  coachingArea?: string;
  /** "How did they respond to feedback or criticism?" — step 4. */
  feedbackResponse?: "Openly, and applied it" | "Mixed" | "Defensively";
  /** @deprecated Previous-redesign field ("How did they handle pressure, conflict, or a tough decision?"). Kept for historical records only. */
  conflictExample?: string;
  honestyConcerns?: "No concerns" | "Some concerns" | "Prefer to discuss by phone";
  /** Clinical (IPS) roles only — not asked of Support Office referees. */
  complianceIncidents?: "None that I know of" | "Yes" | "Prefer to discuss by phone";
  /** Clinical (IPS) roles only — not asked of Support Office referees. */
  licenseStanding?: "Yes" | "No" | "N/A" | "Not sure";
  /** Shown/collected only when honestyConcerns or complianceIncidents is "Prefer to discuss by phone". */
  preferPhoneNumber?: string;
  /** @deprecated Pre-redesign 1-5 field. Kept for historical records; new submissions write `recommendHire` instead. */
  overallRecommendScore?: number;
  /** Overall "would you recommend hiring them" scale — step 4, replaces `overallRecommendScore`. */
  recommendHire?: RecommendHireAnswer;
  /** "OK to contact you again if we have follow-up questions?" */
  consentToContact?: boolean;
  notes?: string;
  /** True once this referee signed in with Google on /referee and it matched the email on file. */
  googleVerified?: boolean;
  /** The actual Google account email used to sign in — may differ from `email` on a TA override. */
  googleVerifiedEmail?: string;
  /** Set (to a staff name/email) when a TA manually overrides a Google-verification mismatch. */
  googleVerifiedOverrideBy?: string;
  /** True once a reminder email has gone out for this referee's 24h-no-response nudge. */
  reminder24hSent?: boolean;
  /** True once a reminder has gone out for this referee's 48h-no-response nudge — same convention as reminder24hSent, one stage further out. Not yet wired to an actual send (see the recruiter-facing "chase referee" pending task, which nudges in-app off elapsed time alone); this flag is here so a follow-up automation/script can mark one sent without re-sending on every run. */
  reminder48hSent?: boolean;
  /**
   * Opaque JSON snapshot of the referee's in-progress /referee form answers
   * (screens 2-4), autosaved server-side so a link opened on a second
   * device can resume where the first left off — see referee-draft.ts and
   * form-draft.ts, which otherwise autosave to localStorage only. Never
   * read/written field-by-field; cleared (set to undefined) on submit.
   */
  draftJson?: string;
}

/** How a reference check got started — see the two-initiation-path design in SETUP.md. */
export type ReferenceCheckSource = "TA Added" | "Candidate Submitted";

/**
 * Derived, server-written status — never edited directly by a user. Drives
 * the TA verification queue, the "ready for offer" badge/auto-advance, and
 * every Airtable automation's trigger condition for this table.
 */
export type ReferenceCheckStatus =
  | "Awaiting Verification"
  | "Awaiting Responses"
  | "1 Referee In"
  | "Ready for Offer";

/**
 * The AI "intelligence and insights layer" for a reference check — richer
 * than a single summary paragraph: a status/score triad plus structured
 * takeaways a hiring manager can scan without reading every free-text answer.
 * Generated by src/lib/ai/reference-check-summary.ts, persisted on the
 * ReferenceChecks record (not just embedded in the PDF) so it shows on the
 * dashboard card and flows into Penny's chat context.
 */
export interface ReferenceCheckAiInsights {
  overallStatus: AiOverallStatus;
  summary: string;
  recommendationScore: number;
  overallScore: number;
  confidenceScore: number;
  /** Concrete positives worth calling out to a hiring manager, one per entry. */
  keyStrengths: string[];
  /** Concrete concerns or gaps worth probing further, one per entry. */
  areasOfConcern: string[];
  /** How well the referees' accounts agree with each other — blank when fewer than two have responded. */
  consistencyNotes: string;
  /** Questions a TA could ask in a follow-up call to resolve gaps or thin answers. */
  suggestedFollowUps: string[];
  /**
   * One-sentence headline per referee, index-aligned with ReferenceCheck.referees
   * (empty string for a referee who hasn't responded). Was two named fields
   * (referee1Takeaway/referee2Takeaway) before the variable-referee-count change —
   * see the read-side fallback in mappers.ts for historical records.
   */
  refereeTakeaways: string[];
  /** When this was generated — drives "Refresh" vs "Generate" on the dashboard card. */
  generatedAt: string;
}

export interface ReferenceCheck {
  id: string;
  refId: string;
  candidateId: string;
  /** 2 to 4 referees, in the order they were added. Was fixed referee1/referee2 fields before this could vary. */
  referees: RefereeStatus[];
  outcome: "Pending" | "Positive" | "Negative" | "Mixed";
  driveFolderUrl: string | null;
  createdAt: string;
  source: ReferenceCheckSource;
  status: ReferenceCheckStatus;
  /** When a TA confirmed a candidate-submitted record's referee details. Null for TA-added (self-verified) or not-yet-verified records. */
  verifiedAt: string | null;
  verifiedBy: string | null;
  /** When referee emails actually went out — anchors the 24h reminder automation. Null until verified/sent. */
  initiatedAt: string | null;
  /** Last day (YYYY-MM-DD, inclusive, Nairobi time) the referee links work. Null/absent = links never expire. */
  linkExpiresOn?: string | null;
  /** Persisted AI analysis, null until generated (or if generation has never succeeded). */
  aiInsights: ReferenceCheckAiInsights | null;
  /**
   * Permanent PDF backup, auto-generated and attached to Airtable the moment
   * the check reaches "Ready for Offer" (see submitRefereeForm) — independent
   * of this app so the record survives even if the report route/generation
   * logic changes later. Null until that first attach succeeds.
   */
  reportPdfUrl: string | null;
}

export interface Offer {
  id: string;
  offerId: string;
  candidateId: string;
  offeredSalary: number;
  budgetedSalary: number;
  dateSent: string;
  deadline: string;
  outcome: OfferOutcome;
  counterOfferAmount?: number;
  finalAcceptedSalary?: number;
  startDate?: string;
  joined: JoinStatus;
  dropReason?: string;
}

export interface NewEmployee {
  id: string;
  employeeId: string;
  candidateId: string;
  name: string;
  role: string;
  department: string;
  branchId: string;
  startDate: string;
  employmentType: EmploymentType;
  contractEnd?: string;
  confirmation6mo?: "Pending" | "Confirmed" | "Not Confirmed";
  confirmation6moAt?: string;
  requisitionSubmitterName?: string;
  requisitionSubmitterEmail?: string;
}

export interface Reliever {
  id: string;
  relieverId?: string;
  name: string;
  role: string;
  branchesCovered: string[];
  /** YYYY-MM-DD start date for permanent relievers (replaces availability window) */
  startDate?: string;
  email?: string;
  status: "Active" | "Inactive";
  phone: string;
  notes?: string;
}

export interface Locum {
  id: string;
  locumId?: string;
  name: string;
  speciality: string;
  branchesCovered: string[];
  dailyRate: number;
  licenseNumber: string;
  availability: string;
  lastDeployed?: string;
}

/**
 * One branch+cadre's confirmed real-world headcount for a given month —
 * the ground truth the Staffing Projections page can't derive from
 * anywhere else in the system (attrition, informal transfers, maternity
 * leave exclusions aren't tracked by hcFilled). Entered by People Ops.
 * Required HC for the same branch+cadre+month is deliberately NOT stored
 * here — it's derived live from Open Roles' hcApproved so the two can
 * never drift apart. See src/lib/staffing/compute.ts.
 */
export interface StaffingProjection {
  id: string;
  /** First-of-month date, e.g. "2026-09-01" */
  month: string;
  branchId?: string;
  cadre: Cadre;
  currentStaffingHc: number;
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface AutomationLogEntry {
  id: string;
  trigger: string;
  entityType: "Candidate" | "Requisition" | "WorkTrial" | "ReferenceCheck" | "Offer";
  entityId: string;
  channel: "Email" | "SMS" | "Drive" | "Sheets" | "Airtable";
  status: "Success" | "Failed" | "Retrying";
  detail: string;
  timestamp: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRoleName;
  /** Free text — what this person's actual title is, not a permission tier. */
  jobTitle?: string;
  phone?: string;
  /** Airtable Branch record ID (e.g. "recXXXX") — only set for branch_manager. No FK; Branches live in Airtable, not Postgres. */
  branchId?: string;
  dashboardDefault?: DashboardDefaultView;
  emailNotifications?: EmailNotificationPreference;
}
