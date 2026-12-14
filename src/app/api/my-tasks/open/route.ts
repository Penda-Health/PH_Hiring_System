// Opens a task from the "Your tasks" pop-up (src/lib/my-tasks.ts). Approvers
// and BMs act through the same public forms their emails link to, but the
// pop-up can't hold those links: they're signed, and the stored ones may be
// stale. So this route checks the task really is the signed-in person's,
// mints a fresh link, and redirects to it.
//
//   kind=requisition  → /requisition-approval, if they're the current approver
//   kind=bm-feedback  → /bm-feedback, if they're the BM of the trial's branch
//
// GET only, so the middleware's edit-role gate doesn't apply: approvers and
// BMs are usually view-only users.
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserIdentity } from "@/lib/supabase/server";
import { getRecord } from "@/lib/airtable/client";
import { F, TABLE_NAMES } from "@/lib/airtable/field-names";
import { requisitionFromAirtable } from "@/lib/airtable/mappers";
import { encodeApprovalTokenForLink, signBmFeedbackToken, signRequisitionApprovalToken } from "@/lib/forms/tokens";

function appUrl(request: NextRequest) {
  return (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
}

/** Lookup fields come back as arrays; take the first non-empty string. */
function firstString(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x.trim() : "")).find(Boolean) ?? "";
  return typeof v === "string" ? v.trim() : "";
}

function notAvailable(message: string, status: number) {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Task unavailable</title>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#222">
<h1 style="font-size:1.25rem">This task isn't available</h1><p>${message}</p>
<p><a href="/dashboard">Back to the dashboard</a></p></body>`;
  return new NextResponse(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function GET(request: NextRequest) {
  const me = await getCurrentUserIdentity();
  if (!me) return NextResponse.redirect(new URL("/login", request.url));

  const kind = request.nextUrl.searchParams.get("kind");
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return notAvailable("The link is incomplete.", 400);

  try {
    if (kind === "requisition") {
      const record = await getRecord(TABLE_NAMES.Requisitions, id, { fresh: true });
      if (!record) return notAvailable("This requisition no longer exists.", 404);
      const req = requisitionFromAirtable(record);
      if (req.status !== "Pending Approval") {
        return notAvailable(`${req.reqId} has already been decided (${req.status}).`, 409);
      }
      if ((req.currentApproverEmail ?? "").trim().toLowerCase() !== me.email) {
        return notAvailable(`${req.reqId} is now waiting on someone else's approval step.`, 403);
      }
      const token = await signRequisitionApprovalToken({ requisitionId: req.id, stepIndex: req.currentApproverIndex });
      return NextResponse.redirect(`${appUrl(request)}/requisition-approval?token=${encodeApprovalTokenForLink(token)}`);
    }

    if (kind === "bm-feedback") {
      const record = await getRecord(TABLE_NAMES.WorkTrials, id, { fresh: true });
      if (!record) return notAvailable("This work trial no longer exists.", 404);
      const fields = record.fields as Record<string, unknown>;
      if (firstString(fields[F.WorkTrials.BM_EMAIL_LOOKUP]).toLowerCase() !== me.email) {
        return notAvailable("Only the branch's BM can give feedback on this work trial.", 403);
      }
      const candidateId = firstString(fields[F.WorkTrials.CANDIDATE]);
      if (!candidateId) return notAvailable("This work trial has no candidate linked.", 409);
      const token = await signBmFeedbackToken({ workTrialId: id, candidateId }, "90d");
      return NextResponse.redirect(`${appUrl(request)}/bm-feedback?token=${token}`);
    }

    return notAvailable("Unknown task type.", 400);
  } catch (err) {
    console.error(`[api/my-tasks/open] ${kind} ${id} failed:`, err);
    return notAvailable("Something went wrong opening this task. Try again in a minute.", 500);
  }
}
