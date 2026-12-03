"use client";

// Opened by clicking a requisition row: the full request (what, where, why,
// staffing numbers, who asked), every approval step with its outcome, who
// decided, when and their reason, and a dated activity trail. When the
// signed-in user is the current step's approver (or a Recruitment Manager
// overriding) it also lets them approve or reject with a comment. The server
// re-checks all of this; the UI only decides what to offer.
import * as React from "react";
import { Check, Clock, ExternalLink, MinusCircle, ShieldCheck, X } from "lucide-react";
import { Branch, OpenRole, Requisition, RequisitionApprovalLogEntry } from "@/types";
import { Badge } from "@/components/ui/badge";
import { branchName } from "@/lib/requisitions-helpers";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type ApprovalMode = "approver" | "override" | "view";

const DECISION_ERRORS: Record<string, string> = {
  not_approver: "Only the approver named on this step can act on it.",
  stale_step: "This step was already decided — refresh to see where the request is now.",
  not_pending: "This request is no longer pending approval.",
  comment_required: "Add a justification for your decision.",
};

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
}

/** "3 days", "5 hours", "12 minutes" between two instants. */
function duration(fromIso: string, to = new Date()): string {
  const mins = Math.max(0, Math.round((to.getTime() - new Date(fromIso).getTime()) / 60_000));
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"}`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

const VIA_LABEL: Record<RequisitionApprovalLogEntry["via"], string> = {
  "email-link": "via email link",
  "in-app": "in the app",
  override: "Recruitment Manager override",
  system: "automatically",
};

function money(n: number | undefined): string {
  return n === undefined || n === null ? "" : `KES ${n.toLocaleString("en-KE")}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "" || children === false) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export function RequisitionApprovalDialog({
  requisition,
  mode,
  open,
  onOpenChange,
  onDecide,
  branches = [],
  role,
}: {
  requisition: Requisition;
  mode: ApprovalMode;
  branches?: Branch[];
  /** The Open Role created from this requisition once approved, if any. */
  role?: OpenRole;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDecide: (decision: "Approved" | "Rejected", comment: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [comment, setComment] = React.useState("");
  const [submitting, setSubmitting] = React.useState<"Approved" | "Rejected" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setComment("");
      setError(null);
    }
  }, [open]);

  const steps = requisition.approvalSteps ?? [];
  const log = requisition.approvalLog ?? [];
  const pending = requisition.status === "Pending Approval";
  // The Call Centre HRBP step: a sign-off there means "the gap is real".
  const confirmsGap = mode !== "override" && !!steps[requisition.currentApproverIndex]?.confirmsGap;

  async function decide(decision: "Approved" | "Rejected") {
    if (!comment.trim()) {
      setError(DECISION_ERRORS.comment_required);
      return;
    }
    setSubmitting(decision);
    setError(null);
    const result = await onDecide(decision, comment.trim());
    setSubmitting(null);
    if (result.ok) onOpenChange(false);
    else setError(DECISION_ERRORS[result.error] ?? "Something went wrong. Please try again.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {requisition.reqId} · {requisition.roleTitle}
            {requisition.headcount > 1 && <span className="font-normal text-muted-foreground"> × {requisition.headcount}</span>}
          </DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge
              className={
                pending
                  ? "bg-high-bg text-high-fg border-transparent"
                  : requisition.status === "Rejected"
                    ? "bg-critical-bg text-critical-fg border-transparent"
                    : "bg-penda-blue-light text-penda-blue-dark border-transparent"
              }
            >
              {pending ? "Pending approval" : requisition.status}
            </Badge>
            <Badge variant={requisition.segment === "IPS" ? "ips" : "so"}>{requisition.segment}</Badge>
            <Badge variant={requisition.urgency === "Critical" ? "critical" : requisition.urgency === "High" ? "high" : "outline"}>
              {requisition.urgency}
            </Badge>
            <span className="text-xs text-muted-foreground">{requisition.type}</span>
          </div>
        </DialogHeader>

        <div className="space-y-5">
          <Section title="Request">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              <Field label="Role">{requisition.roleTitle}</Field>
              <Field label="Department">{requisition.department}</Field>
              <Field label="Branch">{requisition.branchId ? branchName(requisition.branchId, branches) : ""}</Field>
              <Field label="Reason for the vacancy">{requisition.gapReason ?? requisition.reasonType}</Field>
              <Field label="Headcount requested">{String(requisition.headcount)}</Field>
              <Field label="Level">{requisition.level}</Field>
              <Field label="Employment type">{requisition.employmentType}</Field>
              <Field label="Expected start">
                {requisition.expectedStartDate ? formatWhen(requisition.expectedStartDate).split(",")[0] : ""}
              </Field>
              <Field label="Salary range">
                {requisition.salaryRangeMin || requisition.salaryRangeMax
                  ? [money(requisition.salaryRangeMin), money(requisition.salaryRangeMax)].filter(Boolean).join(" – ")
                  : ""}
              </Field>
              <Field label="Job description">
                {requisition.jdUrl ? (
                  <a href={requisition.jdUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-penda-blue hover:underline">
                    Open JD <ExternalLink className="h-3 w-3" />
                  </a>
                ) : requisition.jdAttached ? (
                  "Attached"
                ) : (
                  ""
                )}
              </Field>
              <Field label="Budget evaluation">{requisition.budgetEvaluationConfirmed ? "Confirmed by requester" : ""}</Field>
            </dl>
          </Section>

          {(requisition.currentHeadcount !== undefined || requisition.labourModelHeadcount !== undefined) && (
            <Section title="Staffing at the branch">
              <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5">
                <Field label="In post now">
                  {requisition.currentHeadcount !== undefined ? String(requisition.currentHeadcount) : ""}
                </Field>
                <Field label="Labour model (optimum)">
                  {requisition.labourModelHeadcount !== undefined ? String(requisition.labourModelHeadcount) : ""}
                </Field>
                <Field label="Gap vs labour model">
                  {requisition.currentHeadcount !== undefined && requisition.labourModelHeadcount !== undefined
                    ? (() => {
                        const gap = requisition.labourModelHeadcount - requisition.currentHeadcount;
                        return gap > 0 ? `${gap} below optimum` : gap < 0 ? `${-gap} above optimum` : "At optimum";
                      })()
                    : ""}
                </Field>
              </dl>
            </Section>
          )}

          {(requisition.justification || requisition.context) && (
            <Section title="Why it's needed">
              {requisition.justification && (
                <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-sm">{requisition.justification}</p>
              )}
              {requisition.context && requisition.context !== requisition.justification && (
                <div>
                  <p className="text-xs text-muted-foreground">Staffing context</p>
                  <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-sm">{requisition.context}</p>
                </div>
              )}
            </Section>
          )}

          <Section title="Requested by">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              <Field label="Name">{requisition.submitterName || requisition.submittedBy}</Field>
              <Field label="Their role">{requisition.submitterRole}</Field>
              <Field label="Email">
                {requisition.submitterEmail ? (
                  <span className="inline-flex items-center gap-1">
                    {requisition.submitterEmail}
                    {requisition.submitterGoogleVerified && (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-label="Verified Google sign-in" />
                    )}
                  </span>
                ) : (
                  ""
                )}
              </Field>
              <Field label="Submitted">{requisition.submittedAt ? formatWhen(requisition.submittedAt) : ""}</Field>
              <Field label="Via">{requisition.source === "public-link" ? "Public request form" : requisition.source === "internal" ? "In the app" : ""}</Field>
            </dl>
          </Section>

          <Section title={`Approval process${steps.length ? ` · ${steps.length} step${steps.length === 1 ? "" : "s"}` : ""}`}>
          {steps.length === 0 ? (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              No approval workflow was configured for {requisition.segment} when this was submitted.
              {pending ? " A Recruitment Manager can approve it directly." : ""}
            </p>
          ) : (
            <ol className="space-y-2">
              {steps.map((step, i) => {
                const entry = [...log].reverse().find((e) => e.stepIndex === i);
                const isCurrent = pending && i === requisition.currentApproverIndex;
                const notReached = !entry && !isCurrent;
                // When this step started waiting: the previous step's decision, else submission.
                const prevDecided = [...log].reverse().find((e) => e.stepIndex === i - 1 && e.decision !== "Rejected");
                const waitingSince = isCurrent
                  ? prevDecided?.decidedAt ?? requisition.approvalRequestedAt ?? requisition.submittedAt
                  : undefined;
                const tone =
                  entry?.decision === "Approved"
                    ? "border-emerald-600/30 bg-emerald-50/60 dark:bg-emerald-950/20"
                    : entry?.decision === "Rejected"
                      ? "border-critical-fg/30 bg-critical-bg/60 dark:bg-critical-bg/10"
                      : isCurrent
                        ? "border-high-fg/30 bg-high-bg/60 dark:bg-high-bg/10"
                        : "";
                return (
                  <li key={step.id ?? i} className={`flex gap-3 rounded-md border p-3 ${tone}`}>
                    <span className="mt-0.5 shrink-0">
                      {entry?.decision === "Approved" ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : entry?.decision === "Rejected" ? (
                        <X className="h-4 w-4 text-destructive" />
                      ) : entry?.decision === "Skipped" ? (
                        <MinusCircle className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Clock className={`h-4 w-4 ${isCurrent ? "text-amber-600" : "text-muted-foreground/40"}`} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                      <p className="font-medium leading-tight">
                        {i + 1}. {step.label}
                        {step.confirmsGap && <span className="ml-1 text-xs font-normal text-muted-foreground">(confirms the gap)</span>}
                        <span className="ml-2 text-xs font-normal">
                          {entry?.decision === "Approved"
                            ? step.confirmsGap ? "Gap confirmed" : "Approved"
                            : entry?.decision === "Rejected"
                              ? step.confirmsGap ? "Gap not confirmed" : "Rejected"
                              : entry?.decision === "Skipped"
                                ? "Skipped"
                                : isCurrent
                                  ? "Waiting"
                                  : requisition.status === "Rejected"
                                    ? "Not reached"
                                    : notReached
                                      ? "Upcoming"
                                      : ""}
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {step.approverEmail
                          ? `${step.approverName} · ${step.approverEmail}`
                          : `${step.approverName ? `${step.approverName} · ` : ""}no Google account on file yet`}
                      </p>
                      {isCurrent && waitingSince && (
                        <p className="text-xs">
                          Waiting {duration(waitingSince)} (since {formatWhen(waitingSince)})
                          {requisition.approvalEmailSent === false && requisition.approvalRequestedAt
                            ? " · approval email not confirmed sent"
                            : requisition.approvalEmailSent
                              ? " · approval email sent"
                              : ""}
                        </p>
                      )}
                      {entry && entry.decision !== "Skipped" && (
                        <p className="text-xs">
                          {formatWhen(entry.decidedAt)} · {VIA_LABEL[entry.via]}
                          {entry.decidedBy && entry.decidedBy !== entry.approverEmail ? ` by ${entry.decidedBy}` : ""}
                        </p>
                      )}
                      {entry?.decision === "Skipped" && (
                        <p className="text-xs text-muted-foreground">
                          {entry.comment === "Same approver as the next step"
                            ? "Skipped: same approver as the next step."
                            : "Skipped: the requester is this step's approver."}
                        </p>
                      )}
                      {entry?.comment && entry.decision !== "Skipped" && (
                        <blockquote className="border-l-2 pl-2 text-xs italic">
                          <span className="not-italic font-medium">Reason: </span>
                          {entry.comment}
                        </blockquote>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* A no-workflow request decided by override has a log entry with no matching step. */}
          {steps.length === 0 &&
            log
              .filter((e) => e.decision !== "Skipped")
              .map((entry, i) => (
              <p key={i} className="text-xs">
                {entry.decision} by {entry.decidedBy} · {formatWhen(entry.decidedAt)}
                {entry.comment ? ` — “${entry.comment}”` : ""}
              </p>
            ))}
          </Section>

          {role && (
            <Section title="Open role">
              <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5">
                <Field label="Role ID">{role.roleId}</Field>
                <Field label="Status">{role.status}</Field>
                <Field label="Filled">{`${role.hcFilled} of ${role.hcApproved}`}</Field>
              </dl>
            </Section>
          )}

          <Section title="Activity">
            <ol className="space-y-1.5 border-l pl-3 text-xs">
              {requisition.submittedAt && (
                <li>
                  <span className="text-muted-foreground">{formatWhen(requisition.submittedAt)}</span> · Submitted by{" "}
                  {requisition.submitterName || requisition.submittedBy}
                </li>
              )}
              {[...log]
                .sort((a, b) => a.decidedAt.localeCompare(b.decidedAt))
                .map((e, i) => (
                  <li key={i}>
                    <span className="text-muted-foreground">{formatWhen(e.decidedAt)}</span> · {e.label}:{" "}
                    {e.decision.toLowerCase()}
                    {e.decision !== "Skipped" && e.decidedBy ? ` by ${e.decidedBy}` : ""}
                    {e.via === "override" ? " (override)" : ""}
                  </li>
                ))}
              {pending && requisition.approvalRequestedAt && (
                <li>
                  <span className="text-muted-foreground">{formatWhen(requisition.approvalRequestedAt)}</span> · Approval
                  email requested for {steps[requisition.currentApproverIndex]?.label ?? "the current step"}
                </li>
              )}
            </ol>
          </Section>

          {pending && mode !== "view" && (
            <div className="space-y-1.5">
              {mode === "override" && (
                <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                  You&apos;re not the approver for this step. Acting as a Recruitment Manager override — it&apos;s logged
                  and shown in Google Chat as an override.
                </p>
              )}
              <Label htmlFor="approval-comment">Justification (required)</Label>
              <Textarea
                id="approval-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                maxLength={1000}
              />
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        {pending && mode !== "view" && (
          <DialogFooter>
            <Button variant="outline" disabled={!!submitting} onClick={() => decide("Rejected")}>
              {submitting === "Rejected" ? "Rejecting…" : confirmsGap ? "Gap doesn't exist" : "Reject"}
            </Button>
            <Button
              disabled={!!submitting}
              onClick={() => decide("Approved")}
              className="bg-penda-blue hover:bg-penda-blue-dark"
            >
              {submitting === "Approved"
                ? "Approving…"
                : mode === "override"
                  ? "Approve (override)"
                  : confirmsGap
                    ? "Confirm gap"
                    : "Approve"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
