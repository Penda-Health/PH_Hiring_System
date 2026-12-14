// What the signed-in person has to act on, shown in the pop-up when they
// open the app (src/components/layout/my-tasks-popup.tsx):
//
//   Requisition approvals: requests pending approval whose current step is
//     theirs (Current Approver Email = their sign-in email).
//   Work trial feedback: trials at a branch where they're the BM (Branches →
//     BM Email) that have happened and still have no BM assessment.
//   Recruitment follow-ups (recruitment staff only): the overdue work-trial
//     feedback and reference checks from src/lib/overdue-followups.ts, plus
//     pending requisitions stuck with no approver email on file.
//
// Approvals and BM feedback link through /api/my-tasks/open, which checks
// the person again server-side and sends them to a freshly signed form link.
import { Branch, Candidate, ReferenceCheck, Requisition, WorkTrial } from "@/types";
import { findOverdueFollowUps } from "@/lib/overdue-followups";

/** Past this, an unscored trial is stale data, not something to nag a BM about. */
const BM_LOOKBACK_DAYS = 60;

export interface MyTask {
  key: string;
  label: string;
  detail: string;
  /** Short "waiting 3 days" style note; empty when there's no useful date. */
  age: string;
  href: string;
  /** href leaves the dashboard (public form), so open it in a new tab. */
  external: boolean;
}

export interface MyTaskGroup {
  key: "approvals" | "bm-feedback" | "follow-ups";
  title: string;
  tasks: MyTask[];
}

function sameEmail(a: string | undefined | null, b: string | undefined | null): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysSince(iso: string | undefined | null, now: Date): number | null {
  if (!iso) return null;
  const from = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from)) return null;
  return Math.round((Date.parse(`${localIso(now)}T00:00:00Z`) - from) / 86_400_000);
}

function ageText(days: number | null, verb: string): string {
  if (days === null || days < 0) return "";
  if (days === 0) return `${verb} today`;
  return `${verb} ${days} day${days === 1 ? "" : "s"} ago`;
}

export function findMyTasks(
  data: {
    email: string;
    canEdit: boolean;
    requisitions: Requisition[];
    workTrials: WorkTrial[];
    referenceChecks: ReferenceCheck[];
    candidates: Candidate[];
    branches: Branch[];
  },
  now = new Date()
): MyTaskGroup[] {
  const { email } = data;
  const branchName = new Map(data.branches.map((b) => [b.id, b.name]));
  const candidates = new Map(data.candidates.map((c) => [c.id, c]));
  const groups: MyTaskGroup[] = [];

  const approvals: MyTask[] = data.requisitions
    .filter((r) => r.status === "Pending Approval" && sameEmail(r.currentApproverEmail, email))
    .map((r) => ({ r, days: daysSince(r.approvalRequestedAt ?? r.submittedAt, now) }))
    .sort((a, b) => (b.days ?? 0) - (a.days ?? 0))
    .map(({ r, days }) => {
      const step = r.approvalSteps?.[r.currentApproverIndex];
      const where = r.branchId ? branchName.get(r.branchId) : undefined;
      return {
        key: r.id,
        label: `${r.reqId} · ${r.roleTitle}`,
        detail: [where, step?.label ? `your step: ${step.label}` : undefined].filter(Boolean).join(" · "),
        age: ageText(days, "requested"),
        href: `/api/my-tasks/open?kind=requisition&id=${encodeURIComponent(r.id)}`,
        external: true,
      };
    });
  if (approvals.length) groups.push({ key: "approvals", title: "Requisitions waiting for your approval", tasks: approvals });

  const myBranches = new Set(data.branches.filter((b) => sameEmail(b.bmEmail, email)).map((b) => b.id));
  if (myBranches.size) {
    const today = localIso(now);
    const feedback = data.workTrials
      .filter(
        (t) =>
          t.branchId &&
          myBranches.has(t.branchId) &&
          t.date &&
          t.date.slice(0, 10) <= today &&
          !t.formSubmittedAt &&
          t.passFail === "Pending" &&
          t.arrivalMarked !== false &&
          candidates.get(t.candidateId)?.stage === "Work Trial"
      )
      .map((t) => ({ t, days: daysSince(t.date, now) ?? 0 }))
      .filter(({ days }) => days <= BM_LOOKBACK_DAYS)
      .sort((a, b) => b.days - a.days)
      .map(({ t, days }) => ({
        key: t.id,
        label: candidates.get(t.candidateId)?.name ?? t.wtId,
        detail: [t.wtId, branchName.get(t.branchId!), t.specialty].filter(Boolean).join(" · "),
        age: ageText(days, "trial"),
        href: `/api/my-tasks/open?kind=bm-feedback&id=${encodeURIComponent(t.id)}`,
        external: true,
      }));
    if (feedback.length) groups.push({ key: "bm-feedback", title: "Work trials waiting for your feedback", tasks: feedback });
  }

  if (data.canEdit) {
    const overdue = findOverdueFollowUps(data, now);
    const followUps: MyTask[] = [
      ...data.requisitions
        .filter((r) => r.status === "Pending Approval" && !r.currentApproverEmail)
        .map((r) => ({
          key: `req-${r.id}`,
          label: `${r.reqId} · ${r.roleTitle}`,
          detail: "Pending approval but the current step has no approver email. Fix the branch or workflow, then resend.",
          age: "",
          href: "/requisitions",
          external: false,
        })),
      ...overdue.workTrials.map((i) => ({
        key: `wt-${i.key}`,
        label: i.label,
        detail: `BM feedback overdue · ${i.detail}`,
        age: `${i.days} day${i.days === 1 ? "" : "s"} since the trial`,
        href: i.href,
        external: false,
      })),
      ...overdue.references.map((i) => ({
        key: `rc-${i.key}`,
        label: i.label,
        detail: `Reference check open · ${i.detail}`,
        age: `${i.days} day${i.days === 1 ? "" : "s"} since initiated`,
        href: i.href,
        external: false,
      })),
    ];
    if (followUps.length) groups.push({ key: "follow-ups", title: "Recruitment follow-ups", tasks: followUps });
  }

  return groups;
}
