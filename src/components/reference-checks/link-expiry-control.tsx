"use client";

// Shows and edits a reference check's optional "Link Expires On" date: the
// last day (inclusive, Nairobi time) its referee links work. Blank means the
// links never expire. The server enforces it on every use of a link (see
// isRefereeLinkExpired in src/lib/forms/tokens.ts), so changing it here also
// applies to links that were already emailed: extend or clear it to revive a
// late referee's link, or set a past date to shut all of them off.
import * as React from "react";
import { CalendarClock } from "lucide-react";
import { ReferenceCheck } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Today's date in Nairobi (EAT, UTC+3) as YYYY-MM-DD. */
function todayInNairobi(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDay(day: string): string {
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function LinkExpiryControl({
  refCheck,
  canEdit,
  onSave,
}: {
  refCheck: ReferenceCheck;
  canEdit: boolean;
  onSave: (id: string, patch: Partial<ReferenceCheck>) => void;
}) {
  const current = refCheck.linkExpiresOn?.slice(0, 10) || null;
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(current ?? "");

  const expired = !!current && current < todayInNairobi();

  function startEditing() {
    setDraft(current ?? "");
    setEditing(true);
  }

  function save(value: string | null) {
    onSave(refCheck.id, { linkExpiresOn: value });
    setEditing(false);
  }

  if (editing) {
    return (
      <div className="space-y-2 rounded-md border border-border p-2">
        <p className="text-xs font-medium">Referee links work until (inclusive)</p>
        <Input type="date" value={draft} onChange={(e) => setDraft(e.target.value)} className="h-8 text-xs" />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => save(null)}>
            No expiry
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 bg-penda-blue text-xs text-white hover:bg-penda-blue-dark"
            disabled={!draft}
            onClick={() => save(draft)}
          >
            Save date
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <CalendarClock className="h-3.5 w-3.5" />
        {!current ? (
          "Referee links never expire"
        ) : expired ? (
          <span className="text-destructive">Referee links expired after {formatDay(current)}</span>
        ) : (
          `Referee links work until ${formatDay(current)}`
        )}
      </span>
      {canEdit && (
        <button type="button" onClick={startEditing} className="shrink-0 text-penda-blue hover:underline">
          {current ? "Change" : "Set expiry"}
        </button>
      )}
    </div>
  );
}
