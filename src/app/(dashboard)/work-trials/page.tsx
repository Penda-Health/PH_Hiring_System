"use client";

import * as React from "react";
import { WorkTrial } from "@/types";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { WorkTrialCard } from "@/components/work-trials/work-trial-card";
import { NewWorkTrialDialog } from "@/components/work-trials/new-work-trial-dialog";
import { ScoreEntryDialog } from "@/components/work-trials/score-entry-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, ClipboardCheck, Copy, Download, LayoutList, Columns3, RefreshCw, Trash2, ListChecks, Clock, ClipboardList, CheckCircle2, TrendingUp, X } from "lucide-react";
import {
  getDisplayStatus,
  getFeedbackState,
  FeedbackState,
  getCandidateForTrial,
  getBranchForTrial,
} from "@/lib/work-trial-helpers";
import { ManualReviewDialog } from "@/components/work-trials/work-trial-card";
import { FEEDBACK_STATE_STYLES } from "@/components/work-trials/feedback-state-styles";
import { MONTH_RANGE_OPTIONS, MonthRangeOption } from "@/lib/pipeline-helpers";
import { isWithinMonthRange } from "@/lib/date-utils";
import { StatTile, StatTileRow } from "@/components/ui/stat-tile";
import { SortSelect, useRememberedSort } from "@/components/ui/sort-select";
import { WORK_TRIAL_SORTS, WorkTrialSort, sortWorkTrials } from "@/lib/sorting";

type StatusFilter = "all" | "Awaiting Arrival" | "Awaiting Score" | "Complete";
type BookedFilter = "all" | "booked" | "not-booked";
type ViewMode = "kanban" | "list";

const STATUS_BADGE: Record<string, string> = {
  "Awaiting Arrival": "bg-muted text-muted-foreground border-transparent",
  "Awaiting Score":   "bg-high-bg text-high-fg border-transparent",
  "Complete":         "bg-penda-blue-light text-penda-blue-dark border-transparent",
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

export default function WorkTrialsPage() {
  const {
    workTrials, candidates, branches, openRoles,
    createWorkTrial, updateWorkTrial, deleteWorkTrial, submitWorkTrialScores, canEdit, canDelete,
    extendedLoading,
  } = useRecruitmentData();

  const [view, setView] = React.useState<ViewMode>("kanban");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [bookedFilter, setBookedFilter] = React.useState<BookedFilter>("all");
  const [branchFilter, setBranchFilter] = React.useState("all");
  const [sort, setSort] = useRememberedSort<WorkTrialSort>("work-trials-sort", WORK_TRIAL_SORTS, "activity");
  // Work trials accumulate indefinitely, so default to a recent rolling
  // window rather than dumping every trial the org has ever run onto one
  // page — "Last 30 days" mirrors the same MonthRangeOption pattern the
  // Roles page already uses for closed/filled roles. Widen or pick "All
  // time" to look further back.
  const [monthRange, setMonthRange] = React.useState<MonthRangeOption>("1");
  // Custom date filter — a single day or an explicit range, picked via the
  // two native date inputs in the filter bar. Kept separate from monthRange
  // rather than folded into MonthRangeOption (shared with the Roles page's
  // own preset dropdown): when either is set it takes over date-scoping
  // entirely, see dateFiltered below.
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [syncing, setSyncing] = React.useState(false);
  const [linkCopied, setLinkCopied] = React.useState(false);
  const [scoreDialogTrialId, setScoreDialogTrialId] = React.useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = React.useState<string | null>(null);
  const [downloadingReportId, setDownloadingReportId] = React.useState<string | null>(null);
  const [linkError, setLinkError] = React.useState<string | null>(null);
  const [reviewTrialId, setReviewTrialId] = React.useState<string | null>(null);

  const unsynced = React.useMemo(() => {
    const linked = new Set(workTrials.map((t) => t.candidateId));
    return candidates.filter((c) => c.stage === "Work Trial" && !linked.has(c.id));
  }, [candidates, workTrials]);

  async function runSync() {
    if (syncing || unsynced.length === 0 || !canEdit) return;
    setSyncing(true);
    const now = new Date().toISOString();
    try {
      await Promise.all(
        unsynced.map((candidate) => {
          const linkedRole = openRoles.find((r) => r.id === candidate.roleId);
          const branch = branches.find((b) => b.name === linkedRole?.location);
          return createWorkTrial({
            id: `wt-${Date.now()}-${candidate.id}`,
            wtId: "",
            candidateId: candidate.id,
            roleId: candidate.roleId || undefined,
            branchId: branch?.id ?? "",
            date: now.slice(0, 10),
            supervisor: branch?.branchManager ?? "",
            createdAt: now,
            arrivalMarked: null,
            scoreTechnical: null,
            scorePatient: null,
            scoreSafety: null,
            scoreCulture: null,
            total: null,
            passFail: "Pending",
            formSubmittedAt: null,
            submittedByRole: null,
            bmApprovedAt: null,
            reminder12hSent: false,
            escalation24hSent: false,
          } as WorkTrial);
        })
      );
    } catch (err) {
      console.error("Failed to sync work trials:", err);
    } finally {
      setSyncing(false);
    }
  }

  const syncedRef = React.useRef(false);
  React.useEffect(() => {
    // workTrials is phase-2 data — it's still an empty array for a moment
    // after candidates (phase 1) have already arrived. Computing `unsynced`
    // off that transient empty array would wrongly flag every "Work Trial"
    // stage candidate as unsynced and auto-create a duplicate WorkTrial
    // record for ones that already have one. Wait for phase 2 to finish.
    if (extendedLoading) return;
    if (syncedRef.current || unsynced.length === 0 || !canEdit) return;
    syncedRef.current = true;
    runSync();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsynced, canEdit, extendedLoading]);

  // Keep dateFrom/dateTo in sync so setting just one side acts as a
  // single-date filter rather than an open-ended "on or after"/"on or
  // before" one — widening the other side is what turns it into a range.
  function setFrom(value: string) {
    setDateFrom(value);
    if (value && (!dateTo || dateTo < value)) setDateTo(value);
  }
  function setTo(value: string) {
    setDateTo(value);
    if (value && (!dateFrom || dateFrom > value)) setDateFrom(value);
  }
  function clearDateFilter() {
    setDateFrom("");
    setDateTo("");
  }

  function copySchedulingLink() {
    navigator.clipboard.writeText(`${window.location.origin}/work-trial-request`).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  async function copyBmLink(trial: WorkTrial) {
    setLinkError(null);
    try {
      const url = await getFormLink({ type: "bm-feedback", workTrialId: trial.id, candidateId: trial.candidateId });
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(trial.id);
      setTimeout(() => setCopiedLinkId(null), 2000);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Failed to copy link");
      setTimeout(() => setLinkError(null), 4000);
    }
  }

  async function downloadReport(trial: WorkTrial, candidateName: string | undefined) {
    setLinkError(null);
    setDownloadingReportId(trial.id);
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
      const filename = disposition.match(/filename="(.+)"/)?.[1] ?? `Work Trial Report - ${candidateName ?? trial.wtId}.pdf`;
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
      setDownloadingReportId(null);
    }
  }

  // Date-range scoping happens first and separately from the rest of the
  // filter bar so statusCounts (the tab badges) reflect the selected window
  // too, rather than counting trials the list below has already hidden.
  //
  // The custom date filter (dateFrom/dateTo) takes over from the preset
  // dropdown entirely when active, and scopes by the trial's own scheduled
  // date (trial.date) rather than createdAt — that's the date being filtered
  // on, not when the record was added to the system. The preset dropdown
  // keeps its createdAt-based "recently added" behavior when no custom date
  // is set.
  const hasCustomDate = Boolean(dateFrom || dateTo);
  const dateFiltered = React.useMemo(() => {
    if (hasCustomDate) {
      return workTrials.filter((t) => {
        const day = (t.date || t.createdAt || "").slice(0, 10);
        if (!day) return false;
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
        return true;
      });
    }
    return workTrials.filter((t) => isWithinMonthRange(t.createdAt || t.date, monthRange));
  }, [workTrials, monthRange, hasCustomDate, dateFrom, dateTo]);

  // Filtered list
  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const matching = dateFiltered.filter((trial) => {
      const candidate = getCandidateForTrial(trial, candidates);
      const status = getDisplayStatus(trial);

      if (statusFilter !== "all" && status !== statusFilter) return false;
      const isBooked = Boolean(trial.branchId && trial.date);
      if (bookedFilter === "booked" && !isBooked) return false;
      if (bookedFilter === "not-booked" && isBooked) return false;
      if (branchFilter !== "all" && trial.branchId !== branchFilter) return false;
      if (q && !candidate?.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return sortWorkTrials(matching, sort, candidates, branches);
  }, [dateFiltered, candidates, branches, statusFilter, bookedFilter, branchFilter, search, sort]);

  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: dateFiltered.length, "Awaiting Arrival": 0, "Awaiting Score": 0, "Complete": 0 };
    for (const t of dateFiltered) counts[getDisplayStatus(t)] = (counts[getDisplayStatus(t)] ?? 0) + 1;
    return counts;
  }, [dateFiltered]);

  // Stats row scopes to the date-range only (dateFiltered) — never to the
  // status/booking/branch/search filters below — so the KPI numbers describe
  // the whole selected window, not whatever narrower slice is on screen.
  const stats = React.useMemo(() => {
    const passCount = dateFiltered.filter((t) => t.passFail === "Pass").length;
    const failCount = dateFiltered.filter((t) => t.passFail === "Fail").length;
    const decided = passCount + failCount;
    return {
      total: dateFiltered.length,
      passCount,
      failCount,
      passRate: decided > 0 ? Math.round((passCount / decided) * 100) : null,
    };
  }, [dateFiltered]);

  const kanbanColumns: { status: StatusFilter; label: string }[] = [
    { status: "Awaiting Arrival", label: "Awaiting Arrival" },
    { status: "Awaiting Score",   label: "Awaiting Score" },
    { status: "Complete",         label: "Complete" },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">Work Trials</h1>
          {extendedLoading && (
            <span className="text-xs text-muted-foreground animate-pulse">Loading…</span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={copySchedulingLink} className="gap-1.5">
            {linkCopied ? <Check className="h-3.5 w-3.5 text-penda-blue" /> : <Copy className="h-3.5 w-3.5" />}
            {linkCopied ? "Copied!" : "Candidate scheduling link"}
          </Button>
          {/* unsynced is only trustworthy once phase-2 data (workTrials) has
              loaded — see the effect above. */}
          {canEdit && !extendedLoading && unsynced.length > 0 && (
            <Button variant="outline" size="sm" onClick={runSync} disabled={syncing} className="gap-1.5">
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing…" : `Sync ${unsynced.length}`}
            </Button>
          )}
          {canEdit && (
            <NewWorkTrialDialog candidates={candidates} branches={branches} onCreate={createWorkTrial} />
          )}
        </div>
      </div>

      {/* Stats — scoped to the date range selected below, not the narrower status/booking/branch/search filters */}
      <StatTileRow>
        <StatTile label="Total in range" value={stats.total} icon={ListChecks} tone="neutral" />
        <StatTile label="Awaiting arrival" value={statusCounts["Awaiting Arrival"] ?? 0} icon={Clock} tone="neutral" />
        <StatTile label="Awaiting score" value={statusCounts["Awaiting Score"] ?? 0} icon={ClipboardList} tone="warning" />
        <StatTile label="Complete" value={statusCounts["Complete"] ?? 0} icon={CheckCircle2} tone="accent" />
        <StatTile
          label="Pass rate"
          value={stats.passRate !== null ? `${stats.passRate}%` : "—"}
          sublabel={stats.passCount + stats.failCount > 0 ? `${stats.passCount} pass · ${stats.failCount} fail` : "No results yet"}
          icon={TrendingUp}
          tone={stats.passRate !== null && stats.passRate >= 70 ? "success" : stats.passRate !== null ? "critical" : "neutral"}
        />
      </StatTileRow>

      {/* Status tabs */}
      <div className="flex gap-1 border-b border-border pb-0">
        {(["all", "Awaiting Arrival", "Awaiting Score", "Complete"] as StatusFilter[]).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 text-sm font-medium rounded-t-md border-b-2 transition-colors ${
              statusFilter === s
                ? "border-penda-blue text-penda-blue"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {s === "all" ? "All" : s}
            <span className="ml-1.5 text-xs text-muted-foreground">
              {statusCounts[s === "all" ? "all" : s] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          placeholder="Search candidate…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-8 w-44 text-sm"
        />

        <Select value={monthRange} onValueChange={(v) => setMonthRange(v as MonthRangeOption)} disabled={hasCustomDate}>
          <SelectTrigger className={`h-8 w-36 text-sm ${hasCustomDate ? "opacity-50" : ""}`}>
            <SelectValue placeholder="Date range" />
          </SelectTrigger>
          <SelectContent>
            {MONTH_RANGE_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Custom date filter — a single day (set just one side) or a range
            (set both), scoped to the trial's own date. Overrides the preset
            dropdown above while active; the × resets back to it. */}
        <div className="flex items-center gap-1">
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="From date"
            className="h-8 w-[8.5rem] text-sm"
          />
          <span className="text-xs text-muted-foreground">–</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setTo(e.target.value)}
            aria-label="To date"
            className="h-8 w-[8.5rem] text-sm"
          />
          {hasCustomDate && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              title="Clear date filter"
              onClick={clearDateFilter}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <Select value={bookedFilter} onValueChange={(v) => setBookedFilter(v as BookedFilter)}>
          <SelectTrigger className="h-8 w-40 text-sm">
            <SelectValue placeholder="Booking status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All bookings</SelectItem>
            <SelectItem value="booked">Booked</SelectItem>
            <SelectItem value="not-booked">Not booked</SelectItem>
          </SelectContent>
        </Select>

        <Select value={branchFilter} onValueChange={setBranchFilter}>
          <SelectTrigger className="h-8 w-44 text-sm">
            <SelectValue placeholder="Branch" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All branches</SelectItem>
            {branches.map((b) => (
              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <SortSelect value={sort} onChange={setSort} options={WORK_TRIAL_SORTS} />

        <div className="ml-auto flex items-center gap-1 rounded-md border border-border p-0.5">
          <button
            onClick={() => setView("kanban")}
            title="Kanban"
            className={`p-1.5 rounded transition-colors ${view === "kanban" ? "bg-penda-blue text-white" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Columns3 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setView("list")}
            title="List"
            className={`p-1.5 rounded transition-colors ${view === "list" ? "bg-penda-blue text-white" : "text-muted-foreground hover:text-foreground"}`}
          >
            <LayoutList className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {linkError && (
        <p className="text-sm text-destructive">{linkError}</p>
      )}

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {extendedLoading ? "Loading work trials…" : "No work trials match these filters."}
        </p>
      ) : view === "kanban" ? (
        /* ── Kanban view ──────────────────────────────────────────────────── */
        statusFilter === "all" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            {kanbanColumns.map((col) => {
              const colTrials = filtered.filter((t) => getDisplayStatus(t) === col.status);
              // In Awaiting Score, group by why it's waiting: unconfirmed
              // arrivals first (the BM hasn't touched them), then no-shows
              // to close out, then arrived-and-awaiting-scores. Within each
              // group the chosen sort order is kept (Array.sort is stable).
              const feedbackCounts = new Map<FeedbackState, number>();
              if (col.status === "Awaiting Score") {
                const order: Record<FeedbackState, number> = { "arrival-unconfirmed": 0, "no-show": 1, "score-pending": 2 };
                colTrials.sort((a, b) => order[getFeedbackState(a)!] - order[getFeedbackState(b)!]);
                for (const t of colTrials) {
                  const f = getFeedbackState(t)!;
                  feedbackCounts.set(f, (feedbackCounts.get(f) ?? 0) + 1);
                }
              }
              return (
                <div key={col.status} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{col.label}</span>
                    <Badge variant="outline" className="text-xs">{colTrials.length}</Badge>
                  </div>
                  {feedbackCounts.size > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {(Object.keys(FEEDBACK_STATE_STYLES) as FeedbackState[])
                        .filter((f) => feedbackCounts.has(f))
                        .map((f) => (
                          <span key={f} className="flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${FEEDBACK_STATE_STYLES[f].dot}`} />
                            {FEEDBACK_STATE_STYLES[f].label} · {feedbackCounts.get(f)}
                          </span>
                        ))}
                    </div>
                  )}
                  {colTrials.length === 0 ? (
                    <p className="text-xs text-muted-foreground px-1">None</p>
                  ) : (
                    colTrials.map((trial) => (
                      <WorkTrialCard
                        key={trial.id}
                        trial={trial}
                        onSubmitScores={submitWorkTrialScores}
                        onUpdate={updateWorkTrial}
                        onDelete={deleteWorkTrial}
                      />
                    ))
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((trial) => (
              <WorkTrialCard
                key={trial.id}
                trial={trial}
                onSubmitScores={submitWorkTrialScores}
                onUpdate={updateWorkTrial}
                onDelete={deleteWorkTrial}
              />
            ))}
          </div>
        )
      ) : (
        /* ── List view ────────────────────────────────────────────────────── */
        <div className="rounded-lg border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b border-border">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Candidate</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground hidden md:table-cell">Branch / Date</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground hidden lg:table-cell">Supervisor</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((trial) => {
                const candidate = getCandidateForTrial(trial, candidates);
                const branch = getBranchForTrial(trial, branches);
                const role = openRoles.find((r) => r.id === (trial.roleId ?? candidate?.roleId));
                const status = getDisplayStatus(trial);
                const pendingApproval = trial.formSubmittedAt && trial.submittedByRole === "Incharge" && !trial.bmApprovedAt;

                return (
                  <tr key={trial.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium">{candidate?.name ?? <span className="text-destructive/70">Unlinked</span>}</p>
                      {role && <p className="text-xs text-muted-foreground">{role.title} · {role.department}</p>}
                      {trial.roleCategory && (
                        <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium mt-0.5 ${
                          trial.roleCategory === "Specialist"
                            ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                            : "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300"
                        }`}>
                          {trial.roleCategory === "Specialist" && trial.specialty ? trial.specialty : trial.roleCategory}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      {branch ? (
                        <>
                          <p className="font-medium">{branch.name}</p>
                          <p className="text-xs text-muted-foreground">{trial.date || "No date"}</p>
                        </>
                      ) : (
                        <span className="text-muted-foreground text-xs italic">Not booked</span>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell text-muted-foreground text-xs">
                      {trial.supervisor || <span className="italic">Not set</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        {(() => {
                          const f = getFeedbackState(trial);
                          return f ? (
                            <Badge className={FEEDBACK_STATE_STYLES[f].badge}>{FEEDBACK_STATE_STYLES[f].label}</Badge>
                          ) : (
                            <Badge className={STATUS_BADGE[status]}>{status}</Badge>
                          );
                        })()}
                        {pendingApproval && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">Pending BM approval</p>
                        )}
                        {status === "Complete" && trial.total !== null && (
                          <p className="text-xs text-muted-foreground">
                            {trial.total} — <span className={trial.passFail === "Pass" ? "text-penda-blue font-medium" : "text-destructive font-medium"}>{trial.passFail}</span>
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {canEdit && candidate && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1"
                            onClick={() => setReviewTrialId(trial.id)}
                          >
                            <ClipboardCheck className="h-3 w-3" />
                            Review
                          </Button>
                        )}
                        {status !== "Complete" && !pendingApproval && canEdit && candidate && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => setScoreDialogTrialId(trial.id)}
                          >
                            Scores
                          </Button>
                        )}
                        {candidate && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            title="Copy BM scoring link"
                            onClick={() => copyBmLink(trial)}
                          >
                            {copiedLinkId === trial.id
                              ? <Check className="h-3.5 w-3.5 text-penda-blue" />
                              : <Copy className="h-3.5 w-3.5" />}
                          </Button>
                        )}
                        {trial.total !== null && trial.passFail !== "Pending" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            title="Download report"
                            disabled={downloadingReportId === trial.id}
                            onClick={() => downloadReport(trial, candidate?.name)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-destructive/60 hover:text-destructive hover:bg-destructive/10"
                            title="Delete work trial"
                            onClick={() => {
                              if (window.confirm(`Delete ${candidate?.name ?? "this"}'s work trial? You'll have 30 seconds to undo before it's permanent.`)) {
                                deleteWorkTrial(trial.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ScoreEntryDialog
        open={scoreDialogTrialId !== null}
        onOpenChange={(open) => { if (!open) setScoreDialogTrialId(null); }}
        onSubmit={(scores) => { if (scoreDialogTrialId) submitWorkTrialScores(scoreDialogTrialId, scores); }}
      />

      {(() => {
        const reviewTrial = reviewTrialId ? workTrials.find((t) => t.id === reviewTrialId) : null;
        return reviewTrial ? (
          <ManualReviewDialog
            trial={reviewTrial}
            open
            onOpenChange={(open) => { if (!open) setReviewTrialId(null); }}
          />
        ) : null;
      })()}
    </div>
  );
}
