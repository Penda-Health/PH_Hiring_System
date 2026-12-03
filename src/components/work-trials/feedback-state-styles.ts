// Card/badge shading for Awaiting Score trials, by why they're waiting (see
// getFeedbackState). Lives under components/ so Tailwind's content scan sees
// these class names; src/lib isn't scanned.
import { FeedbackState } from "@/lib/work-trial-helpers";

export const FEEDBACK_STATE_STYLES: Record<FeedbackState, { label: string; card: string; badge: string; dot: string }> = {
  "arrival-unconfirmed": {
    label: "Arrival not confirmed",
    card: "!border-l-4 !border-l-high-fg/70 !bg-high-bg/50 dark:!bg-high-bg/10",
    badge: "bg-high-bg text-high-fg border-transparent",
    dot: "bg-high-fg/70",
  },
  "score-pending": {
    label: "Score pending",
    card: "!border-l-4 !border-l-so-fg/70 !bg-so-bg/50 dark:!bg-so-bg/10",
    badge: "bg-so-bg text-so-fg border-transparent",
    dot: "bg-so-fg/70",
  },
  "no-show": {
    label: "Did not arrive",
    card: "!border-l-4 !border-l-critical-fg/70 !bg-critical-bg/50 dark:!bg-critical-bg/10",
    badge: "bg-critical-bg text-critical-fg border-transparent",
    dot: "bg-critical-fg/70",
  },
};
