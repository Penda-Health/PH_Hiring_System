"use client";

// Warns the recruitment team when Airtable was asked to send an email but
// never confirmed it (see src/lib/email-health.ts). Shown on every dashboard
// page so a dropped Gmail connection is noticed within the hour, not days later.
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, X } from "lucide-react";
import { useRecruitmentData } from "@/lib/data-store/recruitment-context";
import { findStuckEmails, STUCK_AFTER_MINUTES } from "@/lib/email-health";

const DISMISS_KEY = "email-health-dismissed";

function readDismissed(): string {
  try {
    return sessionStorage.getItem(DISMISS_KEY) ?? "";
  } catch {
    return "";
  }
}

export function EmailHealthBanner() {
  const { referenceChecks, requisitions, candidates, canEdit } = useRecruitmentData();
  // Re-check every few minutes so a request crosses the threshold without a reload.
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  const [dismissed, setDismissed] = React.useState("");
  React.useEffect(() => setDismissed(readDismissed()), []);

  const stuck = React.useMemo(
    () => findStuckEmails({ referenceChecks, requisitions, candidates }, now),
    [referenceChecks, requisitions, candidates, now]
  );
  // Dismissing hides this exact set; a new stuck email brings the banner back.
  const signature = stuck.map((s) => s.key).join(",");

  if (!canEdit || stuck.length === 0 || dismissed === signature) return null;

  function dismiss() {
    setDismissed(signature);
    try {
      sessionStorage.setItem(DISMISS_KEY, signature);
    } catch {
      /* private mode: dismiss for this page view only */
    }
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium text-destructive">
            {stuck.length} email{stuck.length === 1 ? "" : "s"} may not have been sent
          </p>
          <p className="text-muted-foreground">
            Airtable has not confirmed sending {stuck.length === 1 ? "this email" : "these emails"} after {STUCK_AFTER_MINUTES}{" "}
            minutes. In Airtable, open Automations and check that the automation is on, its Gmail account is still
            connected, and its run history shows no errors. Then use Resend in the app.
          </p>
          <details>
            <summary className="cursor-pointer text-penda-blue hover:underline">Show which</summary>
            <ul className="mt-2 space-y-1">
              {stuck.map((s) => (
                <li key={s.key} className="flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground">{s.kind}:</span>
                  <Link href={s.href} className="hover:underline">
                    {s.label}
                  </Link>
                  {s.to && <span className="text-muted-foreground">{s.to}</span>}
                  <span className="text-muted-foreground">· requested {fmt(s.requestedAt)}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
