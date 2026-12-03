"use client";

import * as React from "react";
import { WorkTrial } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getDisplayStatus,
  getFeedbackState,
  getCandidateForTrial,
  getBranchForTrial,
  CULTURE_AUTO_FAIL_BELOW,
  TECHNICAL_AUTO_FAIL_BELOW,
} from "@/lib/work-trial-helpers";
import { ScoreEntryDialog } from "./score-entry-dialog";
import { FEEDBACK_STATE_STYLES } from "./feedback-state-styles";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { AI_STATUS_STYLES } from "@/lib/reference-check-helpers";
import { CalendarPlus, Check, ChevronDown, ClipboardCheck, Copy, Download, Mail, Pencil, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { ResendEmailDialog } from "./resend-email-dialog";
import { daysOfTrial, dayNumberOf, latestDayOf } from "@/lib/work-trial-days";

const STATUS_STYLES: Record<string, string> = {
  "Awaiting Arrival": "bg-muted text-muted-foreground border-transparent",
  "Awaiting Score":   "bg-high-bg text-high-fg border-transparent",
  Complete:           "bg-penda-blue-light text-penda-blue-dark border-transparent",
};

async function getFormLink(body: Record<string, unknown>): Promise<string> {
  const res = await fetch("/api/forms/get-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to get link");
  }
  const { url } = await res.json();
  return url as string;
}

// ── Manual Review Dialog ─────────────────────────────────────────────────────
// Exported so the list view in work-trials/page.tsx can open it per-row.

type ReviewOutcome = "Pass" | "Fail" | "Did Not Attend";

export function ManualReviewDialog({
  trial,
  open,
  onOpenChange,
}: {
  trial: WorkTrial;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { candidates, branches, openRoles, canEdit, updateWorkTrial, updateCandidateStage, generateWorkTrialAiInsights } =
    useRecruitmentData();
  const candidate = getCandidateForTrial(trial, candidates);
  const branch = getBranchForTrial(trial, branches);
  const role = openRoles.find((r) => r.id === (trial.roleId ?? candidate?.roleId));

  const [generatingInsights, setGeneratingInsights] = React.useState(false);
  const [insightsError, setInsightsError] = React.useState<string | null>(null);

  const [outcome, setOutcome] = React.useState<ReviewOutcome>(
    trial.arrivalMarked === false ? "Did Not Attend"
      : trial.passFail === "Pass" ? "Pass"
      : trial.passFail === "Fail" ? "Fail"
      : "Pass"
  );
  const [advanceStage, setAdvanceStage] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setOutcome(
        trial.arrivalMarked === false ? "Did Not Attend"
          : trial.passFail === "Pass" ? "Pass"
          : trial.passFail === "Fail" ? "Fail"
          : "Pass"
      );
      setAdvanceStage(false);
    }
  }, [open, trial]);

  const cultureAutoFail =
    trial.scoreCulture !== null &&
    trial.scoreCulture < CULTURE_AUTO_FAIL_BELOW;
  const technicalAutoFail =
    trial.scoreTechnical !== null &&
    trial.scoreTechnical < TECHNICAL_AUTO_FAIL_BELOW;

  // The Select is disabled (and its "Pass" option unselectable) once
  // auto-fail applies, but `outcome` state can still be sitting on "Pass"
  // from initial load (e.g. trial.passFail was "Pass" before these scores
  // were entered) — the dropdown being disabled doesn't reset it. Everywhere
  // that decides what actually gets saved/labelled must go through this
  // effective value, not the raw `outcome` state, or the save could silently
  // persist a Pass the UI is showing as a locked Fail.
  const effectiveOutcome: ReviewOutcome =
    cultureAutoFail || technicalAutoFail
      ? outcome === "Did Not Attend" ? "Did Not Attend" : "Fail"
      : outcome;

  async function handleSave() {
    setSaving(true);
    try {
      const patch: Partial<WorkTrial> = {
        arrivalMarked: effectiveOutcome === "Did Not Attend" ? false : true,
        passFail: effectiveOutcome === "Pass" ? "Pass" : "Fail",
        formSubmittedAt: trial.formSubmittedAt ?? new Date().toISOString(),
        // Fill in a placeholder total of 0 so the record counts as "Complete"
        total: effectiveOutcome === "Did Not Attend" ? 0 : (trial.total ?? 0),
      };
      updateWorkTrial(trial.id, patch);

      if (effectiveOutcome === "Pass" && advanceStage && candidate) {
        updateCandidateStage(candidate.id, "Reference Check");
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  const hasScores = trial.scoreTechnical !== null || trial.scorePatient !== null || trial.scoreCulture !== null;
  // The six detailed comment fields only exist for "Online" submissions (see
  // WorkTrial.submissionMethod) — an uploaded paper form only ever has
  // overallRecommendation. Gate the whole "Written feedback" block on
  // whether there's anything at all to show, rather than always rendering
  // six mostly-empty rows.
  const hasQualitativeFeedback = Boolean(
    trial.commentCulture?.trim() ||
      trial.commentPatient?.trim() ||
      trial.commentTechnical?.trim() ||
      trial.strengths?.trim() ||
      trial.areasOfDevelopment?.trim() ||
      trial.overallRecommendation?.trim()
  );

  async function handleGenerateInsights() {
    setInsightsError(null);
    setGeneratingInsights(true);
    try {
      await generateWorkTrialAiInsights(trial.id);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : "Failed to generate AI insights");
      setTimeout(() => setInsightsError(null), 4000);
    } finally {
      setGeneratingInsights(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Manual Review</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Summary */}
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-0.5">
            <p className="font-medium">{candidate?.name ?? "Unknown candidate"}</p>
            {role && <p className="text-muted-foreground text-xs">{role.title}</p>}
            <p className="text-muted-foreground text-xs">
              {branch?.name ?? "No branch"} · {trial.date || "No date"}
            </p>
            {trial.roleCategory && (
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium mt-0.5 ${
                trial.roleCategory === "Specialist"
                  ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                  : "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300"
              }`}>
                {trial.roleCategory === "Specialist" && trial.specialty
                  ? `Specialist · ${trial.specialty}`
                  : trial.roleCategory}
              </span>
            )}
          </div>

          {/* Existing scores (if any) */}
          {hasScores && (
            <div className="rounded-lg border border-border divide-y divide-border text-sm">
              {trial.scoreCulture !== null && (
                <div className="flex justify-between px-3 py-2">
                  <span className="text-muted-foreground">Culture Fit (40%)</span>
                  <span className={cultureAutoFail ? "text-destructive font-semibold" : "font-medium"}>
                    {trial.scoreCulture / 10}/10
                    {cultureAutoFail && " — auto-fail"}
                  </span>
                </div>
              )}
              {trial.scorePatient !== null && (
                <div className="flex justify-between px-3 py-2">
                  <span className="text-muted-foreground">Patient Experience (40%)</span>
                  <span className="font-medium">{trial.scorePatient / 10}/10</span>
                </div>
              )}
              {trial.scoreTechnical !== null && (
                <div className="flex justify-between px-3 py-2">
                  <span className="text-muted-foreground">Technical Fit (20%)</span>
                  <span className={technicalAutoFail ? "text-destructive font-semibold" : "font-medium"}>
                    {trial.scoreTechnical / 10}/10
                    {technicalAutoFail && " — auto-fail"}
                  </span>
                </div>
              )}
              {trial.total !== null && (
                <div className="flex justify-between px-3 py-2 bg-muted/40">
                  <span className="font-medium">Total</span>
                  <span className="font-semibold">{trial.total}/100</span>
                </div>
              )}
            </div>
          )}

          {/* Written feedback — the qualitative comment/strengths/development
              fields exist on the record already but were never surfaced here
              before, so a reviewer only ever saw three numbers. */}
          {hasQualitativeFeedback && (
            <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Written feedback</p>
              {trial.commentCulture?.trim() && (
                <div>
                  <p className="text-xs font-medium">Culture Fit</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.commentCulture.trim()}</p>
                </div>
              )}
              {trial.commentPatient?.trim() && (
                <div>
                  <p className="text-xs font-medium">Patient Experience</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.commentPatient.trim()}</p>
                </div>
              )}
              {trial.commentTechnical?.trim() && (
                <div>
                  <p className="text-xs font-medium">Technical Fit</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.commentTechnical.trim()}</p>
                </div>
              )}
              {trial.strengths?.trim() && (
                <div>
                  <p className="text-xs font-medium text-success-fg">Strengths</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.strengths.trim()}</p>
                </div>
              )}
              {trial.areasOfDevelopment?.trim() && (
                <div>
                  <p className="text-xs font-medium text-high-fg">Areas of development</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.areasOfDevelopment.trim()}</p>
                </div>
              )}
              {trial.overallRecommendation?.trim() && (
                <div>
                  <p className="text-xs font-medium">Overall recommendation</p>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{trial.overallRecommendation.trim()}</p>
                </div>
              )}
            </div>
          )}

          {cultureAutoFail && (
            <p className="text-xs text-destructive rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1.5">
              Culture Fit 6/10 or below — automatic fail rule applies.
            </p>
          )}
          {technicalAutoFail && (
            <p className="text-xs text-destructive rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1.5">
              Technical Fit 6/10 or below — automatic fail rule applies.
            </p>
          )}

          {/* AI Insights — mirrors ReferenceCheckCard's AI Insights section
              (same generate-on-demand, persisted-to-Airtable pattern). Only
              meaningful once there's an actual result to analyze. */}
          {hasScores && (
            <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="h-3.5 w-3.5 text-penda-blue" />
                  AI Insights
                </div>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 shrink-0"
                    title={trial.aiInsights ? "Refresh AI insights" : "Generate AI insights"}
                    onClick={handleGenerateInsights}
                    disabled={generatingInsights}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${generatingInsights ? "animate-spin" : ""}`} />
                  </Button>
                )}
              </div>

              {trial.aiInsights ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={AI_STATUS_STYLES[trial.aiInsights.overallStatus]}>
                      {trial.aiInsights.overallStatus}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      {trial.aiInsights.confidenceScore}% confidence
                    </span>
                  </div>
                  <p className="text-xs text-foreground">{trial.aiInsights.summary}</p>

                  {trial.aiInsights.keyStrengths.length > 0 && (
                    <div>
                      <p className="text-[11px] font-medium text-success-fg">Strengths</p>
                      <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {trial.aiInsights.keyStrengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {trial.aiInsights.areasOfConcern.length > 0 && (
                    <div>
                      <p className="text-[11px] font-medium text-high-fg">Areas of concern</p>
                      <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {trial.aiInsights.areasOfConcern.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {trial.aiInsights.alignmentNotes && (
                    <p className="text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">Score/comment alignment: </span>
                      {trial.aiInsights.alignmentNotes}
                    </p>
                  )}

                  {trial.aiInsights.suggestedFollowUps.length > 0 && (
                    <div>
                      <p className="text-[11px] font-medium text-foreground">Before you decide</p>
                      <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {trial.aiInsights.suggestedFollowUps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p className="text-[10px] text-muted-foreground">
                    Generated {new Date(trial.aiInsights.generatedAt).toLocaleString()}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {canEdit
                    ? "No AI insights yet — click refresh to generate an analysis of the scores and feedback."
                    : "No AI insights generated yet."}
                </p>
              )}
              {insightsError && <p className="text-xs text-destructive">{insightsError}</p>}
            </div>
          )}

          {/* Outcome selector */}
          <div className="space-y-1.5">
            <Label>Outcome</Label>
            <Select
              value={outcome}
              onValueChange={(v) => {
                setOutcome(v as ReviewOutcome);
                if (v !== "Pass") setAdvanceStage(false);
              }}
              disabled={cultureAutoFail || technicalAutoFail}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Pass" disabled={cultureAutoFail || technicalAutoFail}>Pass</SelectItem>
                <SelectItem value="Fail">Fail</SelectItem>
                <SelectItem value="Did Not Attend">Did Not Attend</SelectItem>
              </SelectContent>
            </Select>
            {(cultureAutoFail || technicalAutoFail) && (
              <p className="text-xs text-muted-foreground">Outcome locked to Fail due to auto-fail rule.</p>
            )}
          </div>

          {/* Advance stage toggle — only shown on Pass */}
          {outcome === "Pass" && !cultureAutoFail && !technicalAutoFail && (
            <label className="flex items-start gap-3 rounded-lg border border-penda-blue/30 bg-penda-blue/5 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={advanceStage}
                onChange={(e) => setAdvanceStage(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-penda-blue"
              />
              <div>
                <p className="text-sm font-medium">Advance to Reference Checks</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Moves {candidate?.name ?? "this candidate"} to the Reference Check stage immediately.
                </p>
              </div>
            </label>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className={effectiveOutcome === "Pass" ? "bg-penda-blue hover:bg-penda-blue-dark" : "bg-destructive hover:bg-destructive/90"}
          >
            {saving ? "Saving…" : `Mark as ${effectiveOutcome}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Edit Details Dialog ───────────────────────────────────────────────────────

// Adds Day 2/3/… for candidates (mostly dental) who need more than one day
// before the supervisor can make a call. The new day is its own record —
// own supervisor scoring link, scores and reminders — linked to Day 1.
function AddTrialDayDialog({
  trial,
  nextDay,
  open,
  onOpenChange,
}: {
  trial: WorkTrial;
  nextDay: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { branches, addWorkTrialDay } = useRecruitmentData();
  const [form, setForm] = React.useState({ date: "", branchId: trial.branchId, supervisor: trial.supervisor });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setForm({ date: "", branchId: trial.branchId, supervisor: trial.supervisor });
      setError(null);
    }
  }, [open, trial]);

  const activeBranches = React.useMemo(
    () => branches.filter((b) => b.active !== false || b.id === trial.branchId).sort((a, b) => a.name.localeCompare(b.name)),
    [branches, trial.branchId]
  );

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await addWorkTrialDay(trial, { date: form.date, branchId: form.branchId, supervisor: form.supervisor.trim() });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the day. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Add Day {nextDay}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <p className="text-xs text-muted-foreground">
            Day {nextDay} gets its own supervisor scoring link and scores. The candidate&apos;s overall result is the
            latest day&apos;s verdict.
          </p>
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Branch</Label>
            <Select
              value={form.branchId || undefined}
              onValueChange={(branchId) => {
                const branch = branches.find((b) => b.id === branchId);
                setForm((f) => ({
                  ...f,
                  branchId,
                  supervisor: branchId === f.branchId ? f.supervisor : branch?.branchManager ?? f.supervisor,
                }));
              }}
            >
              <SelectTrigger><SelectValue placeholder="Select branch" /></SelectTrigger>
              <SelectContent>
                {activeBranches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Supervisor</Label>
            <Input
              value={form.supervisor}
              onChange={(e) => setForm((f) => ({ ...f, supervisor: e.target.value }))}
              placeholder="Supervisor name"
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button
            onClick={handleSave}
            disabled={saving || !form.date || !form.branchId || !form.supervisor.trim()}
            className="bg-penda-blue hover:bg-penda-blue-dark"
          >
            {saving ? "Adding…" : `Add Day ${nextDay}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditWorkTrialDialog({
  trial,
  open,
  onOpenChange,
  onSave,
}: {
  trial: WorkTrial;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (patch: Partial<WorkTrial>) => void;
}) {
  const { branches } = useRecruitmentData();
  const [form, setForm] = React.useState({
    date: trial.date,
    branchId: trial.branchId,
    supervisor: trial.supervisor,
    arrivalMarked: trial.arrivalMarked,
  });

  React.useEffect(() => {
    if (open) {
      setForm({
        date: trial.date,
        branchId: trial.branchId,
        supervisor: trial.supervisor,
        arrivalMarked: trial.arrivalMarked,
      });
    }
  }, [open, trial]);

  function handleSave() {
    onSave(form);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit Work Trial</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Branch</Label>
            <Select
              value={form.branchId || "__none"}
              onValueChange={(v) => {
                const branchId = v === "__none" ? "" : v;
                const branch = branches.find((b) => b.id === branchId);
                setForm((f) => ({
                  ...f,
                  branchId,
                  supervisor: branch?.branchManager ?? f.supervisor,
                }));
              }}
            >
              <SelectTrigger><SelectValue placeholder="Select branch" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Not assigned</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Supervisor</Label>
            <Input
              value={form.supervisor}
              onChange={(e) => setForm((f) => ({ ...f, supervisor: e.target.value }))}
              placeholder="Supervisor name"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Arrival</Label>
            <Select
              value={form.arrivalMarked === null ? "pending" : form.arrivalMarked ? "arrived" : "not-arrived"}
              onValueChange={(v) =>
                setForm((f) => ({
                  ...f,
                  arrivalMarked: v === "pending" ? null : v === "arrived",
                }))
              }
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="arrived">Arrived</SelectItem>
                <SelectItem value="not-arrived">Did Not Arrive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} className="bg-penda-blue hover:bg-penda-blue-dark">
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Work Trial Card ───────────────────────────────────────────────────────────

export function WorkTrialCard({
  trial,
  onSubmitScores,
  onUpdate,
  onDelete,
}: {
  trial: WorkTrial;
  onSubmitScores: (id: string, scores: { technical: number; patient: number; culture: number }) => void;
  onUpdate?: (id: string, patch: Partial<WorkTrial>) => void;
  onDelete?: (id: string) => void;
}) {
  const { candidates, branches, openRoles, workTrials, canEdit, canDelete, updateCandidateStage } = useRecruitmentData();
  const [scoreDialogOpen, setScoreDialogOpen] = React.useState(false);
  const [addDayOpen, setAddDayOpen] = React.useState(false);
  const [editDialogOpen, setEditDialogOpen] = React.useState(false);
  const [reviewDialogOpen, setReviewDialogOpen] = React.useState(false);
  const [resendOpen, setResendOpen] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [linkError, setLinkError] = React.useState<string | null>(null);
  const [downloadingReport, setDownloadingReport] = React.useState(false);

  const candidate = getCandidateForTrial(trial, candidates);
  const branch    = getBranchForTrial(trial, branches);
  const role      = openRoles.find((r) => r.id === (trial.roleId ?? candidate?.roleId));
  const status    = getDisplayStatus(trial);
  const feedback  = getFeedbackState(trial);
  const feedbackStyle = feedback ? FEEDBACK_STATE_STYLES[feedback] : null;
  const isOrphaned = !candidate;

  const pendingApproval = trial.formSubmittedAt && trial.submittedByRole === "Incharge" && !trial.bmApprovedAt;
  const cultureAutoFail = trial.scoreCulture !== null && trial.scoreCulture < CULTURE_AUTO_FAIL_BELOW;
  const technicalAutoFail = trial.scoreTechnical !== null && trial.scoreTechnical < TECHNICAL_AUTO_FAIL_BELOW;
  // A report only makes sense once there's a final result — "Pending" means
  // an Incharge submitted but the BM hasn't approved yet (see pendingApproval
  // above), so there's no finished pass/fail to put in a report.
  const reportReady = trial.total !== null && trial.passFail !== "Pending";

  // Multi-day trials — see work-trial-days.ts.
  const days = daysOfTrial(trial, workTrials);
  const dayNumber = dayNumberOf(trial);
  const isMultiDay = days.length > 1;
  const latestDay = latestDayOf(trial, workTrials);
  const supersededBy = latestDay.id !== trial.id ? dayNumberOf(latestDay) : null;
  const nextDay = Math.max(...days.map(dayNumberOf), 1) + 1;
  // Only offered from the latest day, so Day 3 always follows Day 2.
  const canAddDay = canEdit && !isOrphaned && !supersededBy && trial.arrivalMarked !== false;

  async function copyLink(type: "work-trial" | "bm-feedback") {
    setLinkError(null);
    try {
      const url = await getFormLink({ type, workTrialId: trial.id, candidateId: trial.candidateId });
      await navigator.clipboard.writeText(url);
      setCopied(type);
      setTimeout(() => setCopied(null), 2000);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Failed to copy link");
      setTimeout(() => setLinkError(null), 4000);
    }
  }

  async function downloadReport() {
    setLinkError(null);
    setDownloadingReport(true);
    try {
      const res = await fetch(`/api/work-trials/${trial.id}/report`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          err.error === "not_complete"
            ? "This work trial doesn't have a final result yet."
            : "Failed to generate report."
        );
      }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const filename = disposition.match(/filename="(.+)"/)?.[1] ?? `Work Trial Report - ${candidate?.name ?? trial.wtId}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Failed to download report");
      setTimeout(() => setLinkError(null), 4000);
    } finally {
      setDownloadingReport(false);
    }
  }

  function handleDelete() {
    const candidateName = candidate?.name ?? "this candidate";
    const msg = candidate
      ? `Delete ${candidateName}'s work trial?\n\nThey will be moved back to First Interview so they don't reappear here. You can adjust their stage from the Candidates page.`
      : "Delete this unlinked work trial record? You'll have 30 seconds to undo before it's permanent.";
    if (isMultiDay) {
      if (!window.confirm(`Delete Day ${dayNumber} of ${candidateName}'s work trial? The other days are kept.`)) return;
      onDelete?.(trial.id);
      return;
    }
    if (!window.confirm(msg)) return;
    onDelete?.(trial.id);
    // Move the candidate out of Work Trial stage — without this the auto-sync
    // treats them as unsynced and recreates the work trial on next page load.
    if (candidate) updateCandidateStage(candidate.id, "First Interview");
  }

  return (
    <>
      <Card className={isOrphaned ? "border-destructive/40" : feedbackStyle?.card}>
        <CardHeader className="flex flex-row items-start justify-between pb-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base flex items-center gap-2">
              {candidate?.name ?? <span className="text-destructive/80">Unlinked record</span>}
              {(isMultiDay || trial.needsAnotherDay) && (
                <Badge variant="outline" className="text-[10px] font-medium">Day {dayNumber}</Badge>
              )}
            </CardTitle>
            {role ? (
              <p className="text-xs font-medium text-penda-blue/80">{role.title} · {role.department}</p>
            ) : trial.specialty ? (
              // Self-booked candidates (public work-trial link) aren't linked to
              // an OpenRoles record — `role` above is always null for them. The
              // free-text Specialty they picked when booking is the only "role"
              // info that exists for these, so show it instead of nothing.
              <p className="text-xs font-medium text-penda-blue/80">{trial.specialty}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {branch?.name ?? "No branch set"} · {trial.date || "No date set"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {canEdit && !isOrphaned && onUpdate && (
              <button
                type="button"
                onClick={() => setEditDialogOpen(true)}
                title="Edit details"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {canDelete && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                title="Delete work trial"
                className="text-destructive/60 hover:text-destructive transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <Badge className={feedbackStyle?.badge ?? STATUS_STYLES[status]}>
              {feedbackStyle?.label ?? status}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {isOrphaned ? (
            <p className="text-xs text-destructive/70 rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1.5">
              Candidate not found — this record may have been created with test data or the candidate was deleted.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Supervisor: {trial.supervisor || <span className="italic">Not set</span>}
              </p>

              {trial.arrivalMarked !== null && (
                <p className="text-xs">
                  Arrival:{" "}
                  <span className={trial.arrivalMarked ? "text-penda-blue font-medium" : "text-destructive font-medium"}>
                    {trial.arrivalMarked ? "Arrived" : "Did not arrive"}
                  </span>
                </p>
              )}

              {trial.needsAnotherDay && (
                <p className="text-xs rounded-md border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-2 py-1.5">
                  Supervisor asked for another day before a final call — add Day {nextDay}.
                </p>
              )}

              {supersededBy && (
                <p className="text-xs rounded-md border border-border bg-muted px-2 py-1.5 text-muted-foreground">
                  Followed by Day {supersededBy} — the overall result is Day {supersededBy}&apos;s verdict.
                </p>
              )}

              {pendingApproval && (
                <p className="text-xs rounded-md border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-2 py-1.5">
                  Scores submitted by Incharge — pending BM approval
                </p>
              )}

              {cultureAutoFail && (
                <p className="text-xs rounded-md border border-destructive/20 bg-destructive/5 text-destructive px-2 py-1.5">
                  Culture Fit 6/10 or below — automatic fail
                </p>
              )}
              {technicalAutoFail && (
                <p className="text-xs rounded-md border border-destructive/20 bg-destructive/5 text-destructive px-2 py-1.5">
                  Technical Fit 6/10 or below — automatic fail
                </p>
              )}

              {status === "Complete" && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Score label="Culture Fit"         value={trial.scoreCulture} />
                  <Score label="Patient Experience"  value={trial.scorePatient} />
                  <Score label="Technical Fit"       value={trial.scoreTechnical} />
                  {trial.submittedByRole && (
                    <div className="flex items-center gap-1 text-muted-foreground col-span-2 mt-0.5">
                      <span>Scored by:</span>
                      <span className="font-medium text-foreground">{trial.submittedByRole}</span>
                      {trial.bmApprovedAt && <span className="text-penda-blue">· BM approved</span>}
                    </div>
                  )}
                  <div className="col-span-2 flex items-center justify-between rounded-md border border-border p-2 mt-1">
                    <span className="font-medium">Total</span>
                    <Badge variant={trial.passFail === "Pass" ? "ips" : "critical"}>
                      {trial.total} — {trial.passFail}
                    </Badge>
                  </div>
                </div>
              )}

              {(trial.reminder12hSent || trial.escalation24hSent) && (
                <div className="flex gap-2 flex-wrap">
                  {trial.reminder12hSent   && <Badge variant="outline">12h reminder sent</Badge>}
                  {trial.escalation24hSent && <Badge variant="outline">24h escalation sent</Badge>}
                </div>
              )}

              {linkError && (
                <p className="text-xs text-destructive rounded-md border border-destructive/20 bg-destructive/5 px-2 py-1.5">
                  {linkError}
                </p>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                {/* Manual review — shown when no formal score yet */}
                {canEdit && status !== "Complete" && !pendingApproval && (
                  <Button size="sm" variant="outline" onClick={() => setReviewDialogOpen(true)} className="gap-1">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Review
                  </Button>
                )}
                {/* Score via dialog — for in-app scoring */}
                {canEdit && status !== "Complete" && !pendingApproval && (
                  <Button size="sm" variant="outline" onClick={() => setScoreDialogOpen(true)}>
                    Submit Scores
                  </Button>
                )}
                {canAddDay && (
                  <Button
                    size="sm"
                    variant={trial.needsAnotherDay ? "default" : "outline"}
                    onClick={() => setAddDayOpen(true)}
                    className={trial.needsAnotherDay ? "gap-1 bg-penda-blue hover:bg-penda-blue-dark" : "gap-1"}
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Add Day {nextDay}
                  </Button>
                )}
                {/* Quick review on complete trials (to advance stage) — only
                    from the latest day, since that day's verdict is the result. */}
                {canEdit && status === "Complete" && !supersededBy && (
                  <Button size="sm" variant="outline" onClick={() => setReviewDialogOpen(true)} className="gap-1">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Review &amp; Advance
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" className="gap-1">
                      <Copy className="h-3.5 w-3.5" />
                      Copy link
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onClick={() => copyLink("bm-feedback")}>
                      {copied === "bm-feedback" ? <Check className="h-3.5 w-3.5 mr-2 text-penda-blue" /> : <Copy className="h-3.5 w-3.5 mr-2" />}
                      BM / Incharge scoring link
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => copyLink("work-trial")}>
                      {copied === "work-trial" ? <Check className="h-3.5 w-3.5 mr-2 text-penda-blue" /> : <Copy className="h-3.5 w-3.5 mr-2" />}
                      Candidate confirmation link
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={() => setResendOpen(true)} className="gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    Resend email
                  </Button>
                )}
                {reportReady && (
                  <Button size="sm" variant="outline" onClick={downloadReport} disabled={downloadingReport} className="gap-1">
                    <Download className="h-3.5 w-3.5" />
                    {downloadingReport ? "Preparing…" : "Download Report"}
                  </Button>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ScoreEntryDialog
        open={scoreDialogOpen}
        onOpenChange={setScoreDialogOpen}
        onSubmit={(scores) => onSubmitScores(trial.id, scores)}
      />

      {onUpdate && (
        <EditWorkTrialDialog
          trial={trial}
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          onSave={(patch) => onUpdate(trial.id, patch)}
        />
      )}

      <ManualReviewDialog
        trial={trial}
        open={reviewDialogOpen}
        onOpenChange={setReviewDialogOpen}
      />

      {canEdit && (
        <ResendEmailDialog
          trial={trial}
          candidate={candidate}
          branch={branch}
          open={resendOpen}
          onOpenChange={setResendOpen}
        />
      )}

      {canAddDay && (
        <AddTrialDayDialog trial={trial} nextDay={nextDay} open={addDayOpen} onOpenChange={setAddDayOpen} />
      )}
    </>
  );
}

function Score({ label, value }: { label: string; value: number | null }) {
  const display = value !== null ? `${(value / 10).toFixed(1)}/10` : "—";
  return (
    <div className="flex items-center justify-between rounded-md bg-muted px-2 py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{display}</span>
    </div>
  );
}
