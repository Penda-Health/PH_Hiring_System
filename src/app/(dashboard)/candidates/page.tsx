"use client";

import * as React from "react";
import { Candidate } from "@/types";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { CANDIDATE_STAGE_GROUPS, getCandidateStageGroupId } from "@/lib/candidate-stage-groups";
import { CandidatesFilters, CandidatesFilterState } from "@/components/candidates/candidates-filters";
import { CandidatesViewToggle, CandidatesViewMode } from "@/components/candidates/candidates-view-toggle";
import { CandidatesTable } from "@/components/candidates/candidates-table";
import { CandidateGroupColumn } from "@/components/candidates/candidate-group-column";
import { MoveStageDialog } from "@/components/candidates/move-stage-dialog";
import { JoiningDialog } from "@/components/candidates/joining-dialog";
import { dropOffRate, JOINING_STYLES, JoiningState, joiningState } from "@/lib/joining";
import { EditCandidateDialog } from "@/components/candidates/edit-candidate-dialog";
import { CandidateDetailDialog } from "@/components/pipeline/candidate-detail-dialog";
import { NewCandidateDialog } from "@/components/pipeline/new-candidate-dialog";
import { ScheduleInterviewDialog } from "@/components/interviews/schedule-interview-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SortSelect, useRememberedSort } from "@/components/ui/sort-select";
import { CANDIDATE_SORTS, CandidateSort, sortCandidates } from "@/lib/sorting";

const PAGE_SIZE = 20;

export default function CandidatesPage() {
  const {
    candidates,
    openRoles,
    branches,
    canEdit,
    canDelete,
    canManageRoles,
    createCandidate,
    updateCandidate,
    updateCandidateStage,
    hireToBranch,
    updateCandidateJoining,
    deleteCandidate,
    createInterview,
  } = useRecruitmentData();

  const [filters, setFilters] = React.useState<CandidatesFilterState>({
    search: "",
    segment: "All",
    department: "All",
  });
  const [statusGroup, setStatusGroup] = React.useState("all");
  const [view, setView] = React.useState<CandidatesViewMode>("list");
  const [page, setPage] = React.useState(0);
  const [sort, setSort] = useRememberedSort<CandidateSort>("candidates-sort", CANDIDATE_SORTS, "activity");

  const [viewingCandidate, setViewingCandidate] = React.useState<Candidate | null>(null);
  const [editingCandidate, setEditingCandidate] = React.useState<Candidate | null>(null);
  const [movingCandidate, setMovingCandidate] = React.useState<Candidate | null>(null);
  const [schedulingCandidate, setSchedulingCandidate] = React.useState<Candidate | null>(null);
  const [joiningCandidate, setJoiningCandidate] = React.useState<Candidate | null>(null);
  // Joining tracker chip — narrows the list to hires in that joining state.
  const [joiningFilter, setJoiningFilter] = React.useState<JoiningState | "all">("all");

  const joining = React.useMemo(() => {
    const hired = candidates.filter((c) => c.stage === "Hired");
    const count = (state: JoiningState) => hired.filter((c) => joiningState(c) === state).length;
    return {
      upcoming: count("upcoming"),
      overdue: count("overdue"),
      noDate: count("no-date"),
      // joined / dropped / rate — same counts the dashboard metric uses.
      ...dropOffRate(candidates),
    };
  }, [candidates]);

  const roleById = React.useMemo(() => new Map(openRoles.map((r) => [r.id, r])), [openRoles]);

  const filtered = React.useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const matching = candidates.filter((c) => {
      const role = roleById.get(c.roleId ?? "");
      const candidateSegment = c.segment ?? role?.segment;
      const candidateDepartment = c.department ?? role?.department;
      if (filters.segment !== "All" && candidateSegment !== filters.segment) return false;
      if (filters.department !== "All" && candidateDepartment !== filters.department) return false;
      if (statusGroup !== "all" && getCandidateStageGroupId(c.stage) !== statusGroup) return false;
      if (search && !`${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(search)) return false;
      if (joiningFilter !== "all" && (c.stage !== "Hired" || joiningState(c) !== joiningFilter)) return false;
      return true;
    });
    return sortCandidates(matching, sort, openRoles);
  }, [candidates, roleById, openRoles, filters, statusGroup, joiningFilter, sort]);

  React.useEffect(() => setPage(0), [filters, statusGroup, joiningFilter, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function handleReject(candidate: Candidate) {
    if (!window.confirm(`Reject ${candidate.name || "this candidate"}?`)) return;
    updateCandidateStage(candidate.id, "Rejected");
  }

  function handleDelete(candidate: Candidate) {
    if (!window.confirm(`Delete ${candidate.name || "this candidate"}? You'll have 30 seconds to undo before it's permanent.`)) return;
    deleteCandidate(candidate.id);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Candidates</h1>
        <NewCandidateDialog onCreate={createCandidate} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <CandidatesFilters filters={filters} onChange={setFilters} />
          <SortSelect value={sort} onChange={setSort} options={CANDIDATE_SORTS} className="w-48" />
        </div>
        <CandidatesViewToggle view={view} onChange={setView} />
      </div>

      <Tabs value={statusGroup} onValueChange={setStatusGroup}>
        <TabsList className="h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="all" className="gap-1.5">
            All
            <Badge variant="secondary">{candidates.length}</Badge>
          </TabsTrigger>
          {CANDIDATE_STAGE_GROUPS.map((group) => {
            const count = candidates.filter((c) => getCandidateStageGroupId(c.stage) === group.id).length;
            return (
              <TabsTrigger key={group.id} value={group.id} className="gap-1.5">
                {group.label}
                <Badge variant="secondary">{count}</Badge>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs">
        <span className="font-medium">Joining tracker</span>
        {(
          [
            ["upcoming", `Expected to join · ${joining.upcoming}`],
            ["overdue", `Past joining date, not confirmed · ${joining.overdue}`],
            ["joined", `Joined · ${joining.joined}`],
            ["dropped", `Did not join · ${joining.dropped}`],
            ["no-date", `No joining date · ${joining.noDate}`],
          ] as [JoiningState, string][]
        ).map(([state, label]) => (
          <button
            key={state}
            type="button"
            onClick={() => setJoiningFilter((f) => (f === state ? "all" : state))}
            className={`rounded-full border px-2.5 py-1 transition-colors ${
              joiningFilter === state ? "border-penda-blue bg-penda-blue/5" : "hover:border-penda-blue/50"
            } ${JOINING_STYLES[state]}`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto text-muted-foreground">
          Drop-off rate: {joining.rate === null ? "—" : `${joining.rate.toFixed(0)}%`}
          {joining.rate !== null && ` (${joining.dropped} of ${joining.joined + joining.dropped})`}
        </span>
      </div>

      {view === "list" ? (
        <>
          <CandidatesTable
            candidates={paged}
            openRoles={openRoles}
            canEdit={canEdit}
            canDelete={canDelete}
            onViewProfile={setViewingCandidate}
            onEdit={setEditingCandidate}
            onMoveStage={setMovingCandidate}
            onUpdateJoining={setJoiningCandidate}
            onScheduleInterview={setSchedulingCandidate}
            onReject={handleReject}
            onDelete={handleDelete}
          />
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <span className="min-w-[90px] text-center">
                Page {page + 1} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {CANDIDATE_STAGE_GROUPS.map((group) => (
            <CandidateGroupColumn
              key={group.id}
              label={group.label}
              candidates={filtered.filter((c) => getCandidateStageGroupId(c.stage) === group.id)}
              onSelectCandidate={setViewingCandidate}
            />
          ))}
        </div>
      )}

      <CandidateDetailDialog
        candidate={viewingCandidate}
        onOpenChange={(open) => !open && setViewingCandidate(null)}
      />
      <EditCandidateDialog
        candidate={editingCandidate}
        openRoles={openRoles}
        onOpenChange={(open) => !open && setEditingCandidate(null)}
        onSave={updateCandidate}
      />
      <MoveStageDialog
        candidate={movingCandidate}
        openRoles={openRoles}
        onOpenChange={(open) => !open && setMovingCandidate(null)}
        onMove={updateCandidateStage}
        branches={branches}
        onHireToBranch={canManageRoles ? hireToBranch : undefined}
      />
      <JoiningDialog
        candidate={joiningCandidate}
        openRoles={openRoles}
        onOpenChange={(open) => !open && setJoiningCandidate(null)}
        onSave={updateCandidateJoining}
      />
      <ScheduleInterviewDialog
        candidates={candidates}
        onCreate={createInterview}
        defaultCandidateId={schedulingCandidate?.id}
        open={!!schedulingCandidate}
        onOpenChange={(open) => !open && setSchedulingCandidate(null)}
      />
    </div>
  );
}
