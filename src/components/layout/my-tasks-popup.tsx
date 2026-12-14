"use client";

// "Your tasks" pop-up: opens once per browser session, after sign-in, when
// the person has something to act on (see src/lib/my-tasks.ts). Each task
// links straight to where it's done. Closing it keeps it closed for the rest
// of the session; the topbar's bell (MyTasksButton) reopens it.
import * as React from "react";
import Link from "next/link";
import { Bell, ChevronRight, ClipboardCheck, ExternalLink, FileCheck2, Users } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { findMyTasks, MyTaskGroup } from "@/lib/my-tasks";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const SHOWN_KEY = "my-tasks-popup-shown";
const OPEN_EVENT = "my-tasks-popup:open";

const GROUP_ICON = {
  approvals: FileCheck2,
  "bm-feedback": ClipboardCheck,
  "follow-ups": Users,
} as const;

function useMyTasks(): { groups: MyTaskGroup[]; ready: boolean; userId: string | null } {
  const { user } = useAuth();
  const { requisitions, workTrials, referenceChecks, candidates, branches, canEdit, extendedLoading } =
    useRecruitmentData();
  const groups = React.useMemo(
    () =>
      user?.email
        ? findMyTasks({ email: user.email, canEdit, requisitions, workTrials, referenceChecks, candidates, branches })
        : [],
    [user?.email, canEdit, requisitions, workTrials, referenceChecks, candidates, branches]
  );
  // Requisitions and work trials arrive in the second load phase.
  return { groups, ready: !extendedLoading && !!user, userId: user?.id ?? null };
}

export function MyTasksPopup() {
  const { groups, ready, userId } = useMyTasks();
  const [open, setOpen] = React.useState(false);
  const total = groups.reduce((n, g) => n + g.tasks.length, 0);

  // Auto-open once per session per user, as soon as the data is in.
  React.useEffect(() => {
    if (!ready || !userId || total === 0) return;
    let shown: string | null = null;
    try {
      shown = sessionStorage.getItem(SHOWN_KEY);
    } catch {
      /* storage blocked: show it every page load rather than never */
    }
    if (shown === userId) return;
    setOpen(true);
    try {
      sessionStorage.setItem(SHOWN_KEY, userId);
    } catch {
      /* ignore */
    }
  }, [ready, userId, total]);

  React.useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent allowOutsideClose className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-penda-pink" />
            Your tasks
          </DialogTitle>
          <DialogDescription>
            {total === 0
              ? "You're all caught up. Nothing is waiting on you right now."
              : `${total} item${total === 1 ? " is" : "s are"} waiting on you. Click one to open it.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {groups.map((g) => {
            const Icon = GROUP_ICON[g.key];
            return (
              <section key={g.key}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  {g.title}
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{g.tasks.length}</span>
                </h3>
                <ul className="divide-y rounded-md border">
                  {g.tasks.map((t) => {
                    const body = (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{t.label}</p>
                          {t.detail && <p className="text-xs text-muted-foreground">{t.detail}</p>}
                        </div>
                        {t.age && <span className="shrink-0 text-xs text-muted-foreground">{t.age}</span>}
                        {t.external ? (
                          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                      </>
                    );
                    const cls = "flex items-center gap-3 px-3 py-2.5 hover:bg-muted/60 transition-colors";
                    return (
                      <li key={t.key}>
                        {t.external ? (
                          <a href={t.href} target="_blank" rel="noopener" className={cls}>
                            {body}
                          </a>
                        ) : (
                          <Link href={t.href} className={cls} onClick={() => setOpen(false)}>
                            {body}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Remind me later
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Called on log out so the pop-up shows again at the next sign-in in this tab. */
export function resetMyTasksPopup() {
  try {
    sessionStorage.removeItem(SHOWN_KEY);
  } catch {
    /* ignore */
  }
}

/** Topbar bell: shows the task count and reopens the pop-up. */
export function MyTasksButton() {
  const { groups, ready } = useMyTasks();
  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={ready ? `Your tasks (${total})` : "Your tasks"}
      title="Your tasks"
    >
      <Bell className="h-5 w-5" />
      {ready && total > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-penda-pink px-1 text-[10px] font-semibold text-white">
          {total > 99 ? "99+" : total}
        </span>
      )}
    </button>
  );
}
