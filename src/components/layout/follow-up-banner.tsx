"use client";

// Amber banner listing work trials still waiting on BM feedback and reference
// checks open 5+ days (see src/lib/overdue-followups.ts). Collapsed by
// default so it nags without taking over the page.
import * as React from "react";
import Link from "next/link";
import { Clock, X } from "lucide-react";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { findOverdueFollowUps, OverdueItem, REFERENCE_OVERDUE_DAYS } from "@/lib/overdue-followups";

const DISMISS_KEY = "follow-up-banner-dismissed";

function Group({ title, items, unit }: { title: string; items: OverdueItem[]; unit: string }) {
  if (items.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer">
        <span className="font-medium">{items.length}</span> {title}
      </summary>
      <ul className="mt-1.5 mb-1 space-y-1 pl-4">
        {items.map((i) => (
          <li key={i.key} className="flex flex-wrap gap-x-2">
            <Link href={i.href} className="font-medium hover:underline">
              {i.label}
            </Link>
            <span className="opacity-80">{i.detail}</span>
            <span className="opacity-80">
              · {i.days} day{i.days === 1 ? "" : "s"} {unit}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function FollowUpBanner() {
  const { workTrials, referenceChecks, candidates, branches, canEdit, extendedLoading } = useRecruitmentData();
  const [dismissed, setDismissed] = React.useState("");
  React.useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) ?? "");
    } catch {
      /* storage blocked: banner just shows */
    }
  }, []);

  const overdue = React.useMemo(
    () => findOverdueFollowUps({ workTrials, referenceChecks, candidates, branches }),
    [workTrials, referenceChecks, candidates, branches]
  );
  const signature = [...overdue.workTrials, ...overdue.references].map((i) => i.key).join(",");
  const total = overdue.workTrials.length + overdue.references.length;

  // Work trials and reference checks arrive in the second load phase; wait for them.
  if (!canEdit || extendedLoading || total === 0 || dismissed === signature) return null;

  function dismiss() {
    setDismissed(signature);
    try {
      sessionStorage.setItem(DISMISS_KEY, signature);
    } catch {
      /* dismiss for this page view only */
    }
  }

  return (
    <div className="mb-4 rounded-md border border-high-fg/20 bg-high-bg px-4 py-3 text-sm text-high-fg">
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium">
            {total} follow-up{total === 1 ? "" : "s"} overdue
          </p>
          <Group title="work trials waiting on BM feedback" items={overdue.workTrials} unit="since the trial" />
          <Group
            title={`reference checks open ${REFERENCE_OVERDUE_DAYS}+ days`}
            items={overdue.references}
            unit="since initiated"
          />
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
