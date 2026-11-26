import { Mail, MessageSquare, CheckCircle2, Circle } from "lucide-react";
import { RefereeStatus } from "@/types";
import { isStuck } from "@/lib/email-health";

export function RefereeStatusRow({ referee }: { referee: RefereeStatus }) {
  // Asked Airtable to send, but its automation never ticked Email Sent.
  const notSent = !referee.emailSent && !referee.responded && isStuck(referee.sendRequestedAt, Date.now());
  return (
    <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
      <div>
        <p className="font-medium">{referee.name}</p>
        <p className="text-xs text-muted-foreground">{referee.phone}</p>
        {notSent && (
          <p className="text-xs text-destructive">Email not confirmed sent. Check the Airtable automation, then resend.</p>
        )}
      </div>
      <div className="flex items-center gap-3 text-muted-foreground">
        <Mail className={`h-4 w-4 ${referee.emailSent ? "text-penda-blue" : notSent ? "text-destructive" : ""}`} />
        <MessageSquare className={`h-4 w-4 ${referee.smsSent ? "text-penda-blue" : ""}`} />
        {referee.responded ? (
          <CheckCircle2 className="h-4 w-4 text-penda-blue" />
        ) : (
          <Circle className="h-4 w-4" />
        )}
      </div>
    </div>
  );
}
