"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormShell, FormMessage, FormStepper, DraftRestoredBanner, type FormShellBrand } from "@/components/forms/form-shell";
import { DatePickerCalendar } from "@/components/forms/date-picker-calendar";
import { MapPin, Phone, Calendar, CheckCircle2 } from "lucide-react";
import { minBookableDate, MIN_LEAD_HOURS, isCutoffExempt } from "@/lib/work-trial-timing";
import { loadDraft, saveDraft, clearDraft } from "@/lib/forms/work-trial-request-draft";

const BRAND: FormShellBrand = {
  headline: "You're one step from your work trial.",
  lede: "Pick a branch and a day that works — we'll have your supervisor and paperwork ready when you arrive.",
  stats: [
    { value: "9–5", label: "Full day, on-site" },
    { value: "2 wks", label: "Days out to pick from" },
  ],
  note: "It runs like a normal working day, with exposure to the Penda Way, our systems, and our patients. Your Branch Manager/Incharge guides you throughout.",
  footer: "Questions? careers@pendahealth.com",
};

type Branch = {
  id: string;
  name: string;
  city: string;
  address?: string;
  mapPinUrl?: string;
  bmName?: string;
  bmPhone?: string;
};

type SpecialtyConfig = {
  id: string;
  specialty: string;
  displayName: string;
  branchIds: string[];
  availableDays: string[];
  active: boolean;
};

// Day name → JS day number (0=Sun…6=Sat)
const DAY_NAME_TO_NUM: Record<string, number> = {
  Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6,
};

// Cadres that have a secondary sub-role picker. Each entry lists the options
// shown in the second dropdown. The specialty config lookup key (for branch/day
// filtering) is the parent cadre entry, not the sub-role — e.g. selecting
// "Dental Lead" still validates against the "Dental" specialty config.
const SPECIALIST_SUB_ROLES: Record<string, readonly string[]> = {
  "Dental":       ["Dentist", "COHO", "Dental Assistant", "Dental Lead"],
  "Sonographer":  ["Sonographer", "Sonographer Incharge"],
};

// Maps cadre display names back to the specialty config key stored in Airtable.
// Needed where the DEPT_TO_CADRE rename makes the two differ (e.g. "Sonography"
// dept → "Sonographer" cadre but specialty config still has specialty="Sonography").
const CADRE_TO_SPECIALTY_KEY: Record<string, string> = {
  "Sonographer": "Sonography",
};

type IdentifyResult = {
  sessionToken: string;
  candidateName: string;
  isNew: boolean;
  alreadyScheduled: boolean;
  selectedBranchName: string | null;
  selectedDate: string | null;
  selectedBranchAddress: string | null;
  selectedMapPinUrl: string | null;
  selectedBmName: string | null;
  selectedBmPhone: string | null;
  selectedSpecialty: string | null;
};

type ScheduleResult = {
  ok: boolean;
  branchName: string;
  branchAddress: string;
  mapPinUrl: string;
  bmName: string;
  bmPhone: string;
  date: string;
};

function formatDateDisplay(dateStr: string) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-KE", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function WorkTrialRequestForm() {
  const [branches, setBranches] = React.useState<Branch[]>([]);
  const [specialtyConfigs, setSpecialtyConfigs] = React.useState<SpecialtyConfig[]>([]);
  const [availableCadres, setAvailableCadres] = React.useState<string[]>([]);
  const [step, setStep] = React.useState<"identify" | "role" | "schedule" | "done">("identify");

  // Identify step
  const [name, setName] = React.useState("");
  const [phoneLocal, setPhoneLocal] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [identifying, setIdentifying] = React.useState(false);
  const [identifyError, setIdentifyError] = React.useState<string | null>(null);

  // Role step — two-level selection:
  // selectedCadre  = primary dropdown value (e.g. "Dental", "Sonographer", "Nurse")
  // subRole        = secondary dropdown, only for cadres with SPECIALIST_SUB_ROLES
  // selectedRole   = derived final value stored in Airtable
  const [selectedCadre, setSelectedCadre] = React.useState("");
  const [subRole, setSubRole] = React.useState("");
  // "Other" alone tells the BM nothing, so the candidate types the role in.
  const [otherRole, setOtherRole] = React.useState("");

  // Final role stored in Airtable: sub-role when the cadre has sub-options,
  // "Other: <typed role>" for Other, otherwise the cadre name itself (e.g.
  // "Nurse", "Clinical Officer"). Declared up here (not just where it's
  // rendered) because the booked-dates fetch below also needs it to scope
  // "already booked" to this cadre.
  const selectedRole = SPECIALIST_SUB_ROLES[selectedCadre]
    ? subRole
    : selectedCadre === "Other"
      ? otherRole.trim()
        ? `Other: ${otherRole.trim()}`
        : ""
      : selectedCadre;

  // Schedule step
  const [sessionToken, setSessionToken] = React.useState("");
  const [candidateName, setCandidateName] = React.useState("");
  const [branchId, setBranchId] = React.useState("");
  const [date, setDate] = React.useState("");
  const [scheduling, setScheduling] = React.useState(false);
  const [scheduleError, setScheduleError] = React.useState<string | null>(null);
  // Dates already booked at the selected branch — greyed out in the calendar
  const [bookedDates, setBookedDates] = React.useState<string[]>([]);
  const [loadingAvailability, setLoadingAvailability] = React.useState(false);
  // Reschedule mode — candidate changing an existing booking
  const [rescheduling, setRescheduling] = React.useState(false);
  const [existingSpecialty, setExistingSpecialty] = React.useState("");

  // Confirmation data
  const [confirmedBranchName, setConfirmedBranchName] = React.useState("");
  const [confirmedBranchAddress, setConfirmedBranchAddress] = React.useState("");
  const [confirmedMapPinUrl, setConfirmedMapPinUrl] = React.useState("");
  const [confirmedBmName, setConfirmedBmName] = React.useState("");
  const [confirmedBmPhone, setConfirmedBmPhone] = React.useState("");
  const [confirmedDate, setConfirmedDate] = React.useState("");

  // Earliest selectable date — normally "tomorrow", but pushes out further
  // late at night so the trial's 9 AM start still gets its minimum lead time.
  // Deliberately NOT memoized with an empty dep array: this page can sit open
  // for a while (candidate reading the form, BM leaving a tab up), and a
  // value frozen at mount time was letting same-day/too-soon dates slip past
  // the calendar's own greying-out. It's cheap to recompute on every render.
  const minDate = minBookableDate();

  // Latest selectable date — the default rolling window, pulled in by a
  // Recruitment Manager's booking cutoff if one is set (Settings page). Comes
  // from the server (which also enforces it) rather than being hardcoded
  // here, so the two can never disagree. `null` = bookings are fully closed
  // right now (the cutoff has already passed).
  const [maxDate, setMaxDate] = React.useState<Date | null>(null);
  // Same ceiling with the admin cutoff ignored — what a cutoff-exempt cadre
  // (CUTOFF_EXEMPT_CADRES, currently just Dental) actually gets. See
  // `effectiveMaxDate` below, which picks between the two.
  const [maxDateNoCutoff, setMaxDateNoCutoff] = React.useState<Date | null>(null);
  const [loadingConfig, setLoadingConfig] = React.useState(true);

  // Whether a saved draft was restored on mount — drives the "we restored
  // what you filled in" banner on the identify step. `hydrated` gates
  // autosave until after the restore attempt below has run, so a blank
  // first render never overwrites a real draft with empty fields.
  const [draftRestored, setDraftRestored] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    const draft = loadDraft();
    if (draft) {
      setName(draft.name);
      setPhoneLocal(draft.phoneLocal);
      setEmail(draft.email);
      setSelectedCadre(draft.selectedCadre);
      setSubRole(draft.subRole);
      setBranchId(draft.branchId);
      setDate(draft.date);
      const hasContent = Boolean(draft.name || draft.phoneLocal || draft.email);
      setDraftRestored(hasContent);
    }
    setHydrated(true);
  }, []);

  // Debounced autosave — active from the identify step onward, skipped
  // entirely in reschedule mode (see work-trial-request-draft.ts) and once
  // the booking is done.
  React.useEffect(() => {
    if (!hydrated || rescheduling || step === "done") return;
    const hasContent = Boolean(name || phoneLocal || email || selectedCadre || branchId || date);
    if (!hasContent) return;
    const handle = setTimeout(() => {
      saveDraft({ name, phoneLocal, email, selectedCadre, subRole, branchId, date });
    }, 500);
    return () => clearTimeout(handle);
  }, [hydrated, rescheduling, step, name, phoneLocal, email, selectedCadre, subRole, branchId, date]);

  function discardDraftAndRestart() {
    clearDraft();
    setDraftRestored(false);
    setName("");
    setPhoneLocal("");
    setEmail("");
    setSelectedCadre("");
    setSubRole("");
    setBranchId("");
    setDate("");
  }

  React.useEffect(() => {
    fetch("/api/public/work-trial-request")
      .then((r) => r.json())
      .then((d) => {
        setBranches(d.branches ?? []);
        setSpecialtyConfigs((d.specialtyConfigs ?? []).filter((s: SpecialtyConfig) => s.active));
        setAvailableCadres(d.availableCadres ?? []);
        setMaxDate(d.maxDate ? new Date(`${d.maxDate}T00:00:00`) : null);
        setMaxDateNoCutoff(d.maxDateNoCutoff ? new Date(`${d.maxDateNoCutoff}T00:00:00`) : null);
      })
      .catch(() => {})
      .finally(() => setLoadingConfig(false));
  }, []);

  // Dental is exempt from the Settings-page booking cutoff (its own branch+
  // day constraints already cap how far out it can be booked) — see
  // CUTOFF_EXEMPT_CADRES in work-trial-timing.ts, the shared source of truth
  // for this exemption on both client and server.
  const effectiveMaxDate = isCutoffExempt(selectedCadre) ? maxDateNoCutoff : maxDate;
  const bookingClosed = !loadingConfig && !effectiveMaxDate;

  // When the branch (or cadre) changes: fetch already-booked dates so the
  // calendar can grey them out, and clear any previously selected date that
  // might now clash. Scoped to this cadre — a branch can run one trial per
  // cadre per day, but different cadres don't compete for the same slot.
  const cadreForAvailability = rescheduling ? existingSpecialty : selectedRole;
  React.useEffect(() => {
    if (!branchId) {
      setBookedDates([]);
      return;
    }
    setLoadingAvailability(true);
    const cadreParam = cadreForAvailability ? `&cadre=${encodeURIComponent(cadreForAvailability)}` : "";
    fetch(`/api/public/work-trial-request?branchId=${encodeURIComponent(branchId)}&bookedDates=true${cadreParam}`)
      .then((r) => r.json())
      .then((d) => {
        const dates: string[] = d.bookedDates ?? [];
        setBookedDates(dates);
        // If the previously chosen date is now booked at the new branch, reset it
        setDate((prev) => (prev && dates.includes(prev) ? "" : prev));
      })
      .catch(() => setBookedDates([]))
      .finally(() => setLoadingAvailability(false));
  }, [branchId, cadreForAvailability]);

  function handlePhoneChange(e: React.ChangeEvent<HTMLInputElement>) {
    setPhoneLocal(e.target.value.replace(/\D/g, "").slice(0, 9));
  }

  // Kenyan mobile local numbers (9 digits, no leading 0): traditional lines
  // start with 7 (07xx), newer ranges issued since ~2018 start with 1 (01xx).
  const phoneValid = phoneLocal.length === 9 && (phoneLocal[0] === "7" || phoneLocal[0] === "1");
  const emailValid = EMAIL_RE.test(email.trim());

  async function handleIdentify(e: React.FormEvent) {
    e.preventDefault();
    setIdentifyError(null);
    if (!phoneValid) {
      setIdentifyError("Enter your 9-digit number starting with 7 or 1 (e.g. 712 345 678 or 112 345 678).");
      return;
    }
    if (!emailValid) {
      setIdentifyError("Enter a valid email address.");
      return;
    }
    setIdentifying(true);
    try {
      const res = await fetch("/api/public/work-trial-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "identify", name: name.trim(), phone: phoneLocal, email: email.trim() }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "server_error");

      const data = body as IdentifyResult;
      setCandidateName(data.candidateName || name.trim());
      setSessionToken(data.sessionToken);

      if (data.alreadyScheduled) {
        setConfirmedBranchName(data.selectedBranchName ?? "");
        setConfirmedBranchAddress(data.selectedBranchAddress ?? "");
        setConfirmedMapPinUrl(data.selectedMapPinUrl ?? "");
        setConfirmedBmName(data.selectedBmName ?? "");
        setConfirmedBmPhone(data.selectedBmPhone ?? "");
        setConfirmedDate(data.selectedDate ?? "");
        setExistingSpecialty(data.selectedSpecialty ?? "");
        setStep("done");
      } else {
        setStep("role");
      }
    } catch (err) {
      setIdentifyError(
        err instanceof Error && err.message === "server_error"
          ? "Something went wrong. Please try again or contact careers@pendahealth.com."
          : (err instanceof Error ? err.message : "Something went wrong.")
      );
    } finally {
      setIdentifying(false);
    }
  }

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault();
    setScheduleError(null);
    setScheduling(true);
    try {
      // Derive category + specialty. On reschedule the candidate skips the role
      // step so we reuse the specialty stored from their original booking.
      const isSpecialty = Boolean(activeSpecialtyConfig);
      const res = await fetch("/api/public/work-trial-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "schedule",
          sessionToken,
          branchId,
          date,
          reschedule: rescheduling,
          // Rescheduling: send the original specialty (role step was skipped).
          // New booking: derive from the role step selection.
          ...(rescheduling
            ? { specialty: existingSpecialty }
            : {
                roleCategory: isSpecialty ? "Specialist" : "General",
                specialty: selectedRole,
              }),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "server_error");

      const data = body as ScheduleResult;
      setConfirmedBranchName(data.branchName ?? "");
      setConfirmedBranchAddress(data.branchAddress ?? "");
      setConfirmedMapPinUrl(data.mapPinUrl ?? "");
      setConfirmedBmName(data.bmName ?? "");
      setConfirmedBmPhone(data.bmPhone ?? "");
      setConfirmedDate(data.date ?? date);
      setRescheduling(false);
      clearDraft();
      setStep("done");
    } catch (err) {
      const bodyErr = err instanceof Error ? err.message : "";
      setScheduleError(
        bodyErr === "session_expired"
          ? "Your session expired. Please go back and re-enter your details."
          : bodyErr === "sunday_date"
          ? "Sundays are not available. Please pick a different day."
          : bodyErr === "reschedule_cutoff_passed"
          ? "Changes are no longer possible — your work trial is tomorrow or today. Contact careers@pendahealth.com if you have an urgent issue."
          : bodyErr === "too_soon"
          ? `That date is too soon — please pick a date at least ${MIN_LEAD_HOURS} hours out.`
          : bodyErr === "invalid_branch_for_specialty"
          ? `That branch doesn't offer ${selectedRole || "specialist"} work trials. Please select a different branch.`
          : bodyErr === "invalid_day_for_specialty"
          ? `That day is not available for ${selectedRole || "specialist"} work trials. Please pick another date.`
          : bodyErr === "outside_booking_window"
          ? "That date is outside the current booking window. Please pick an earlier date, or contact careers@pendahealth.com if you need help."
          : "Something went wrong. Please try again."
      );
    } finally {
      setScheduling(false);
    }
  }

  // ── Derived values ────────────────────────────────────────────────────────
  // Specialty config lookup: some cadre names differ from the Airtable specialty
  // key (e.g. "Sonographer" cadre ↔ "Sonography" config). CADRE_TO_SPECIALTY_KEY
  // bridges that; anything not in the map uses the cadre name directly.
  const activeSpecialtyConfig = React.useMemo(
    () => specialtyConfigs.find(
      (s) => s.specialty === (CADRE_TO_SPECIALTY_KEY[selectedCadre] ?? selectedCadre)
    ) ?? null,
    [selectedCadre, specialtyConfigs]
  );

  // Candidates may reschedule up to 1 day before their trial.
  const canReschedule = React.useMemo(() => {
    if (!confirmedDate) return false;
    const trialDate = new Date(`${confirmedDate}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysDiff = Math.floor((trialDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return daysDiff >= 1;
  }, [confirmedDate]);

  const filteredBranches = React.useMemo(
    () => (activeSpecialtyConfig && activeSpecialtyConfig.branchIds.length > 0
      ? branches.filter((b) => activeSpecialtyConfig.branchIds.includes(b.id))
      : branches),
    [activeSpecialtyConfig, branches]
  );

  const allowedDayNumbers = React.useMemo<number[] | undefined>(
    () => (activeSpecialtyConfig && activeSpecialtyConfig.availableDays.length > 0
      ? activeSpecialtyConfig.availableDays
          .map((d) => DAY_NAME_TO_NUM[d])
          .filter((n): n is number => n !== undefined)
      : undefined),
    [activeSpecialtyConfig]
  );

  const allowedDaysLabel = React.useMemo(() => {
    if (!allowedDayNumbers) return "Weekdays only · Mon – Sat available";
    const names = (activeSpecialtyConfig?.availableDays ?? []).join(", ");
    return `Available days: ${names}`;
  }, [allowedDayNumbers, activeSpecialtyConfig]);

  // ── Identify step ─────────────────────────────────────────────────────────
  if (step === "identify") {
    return (
      <FormShell brand={BRAND}
        title="Work Trial Scheduling"
        subtitle="Enter your details below to confirm your work trial at Penda Health."
      >
        <form onSubmit={handleIdentify} className="space-y-5">
          <FormStepper step={1} total={3} label="Your details" />
          {draftRestored && <DraftRestoredBanner onDiscard={discardDraftAndRestart} />}
          <div className="rounded-lg border border-penda-blue-light/50 bg-penda-blue/5 p-4 text-sm text-foreground/80 space-y-2.5">
            <p className="font-semibold text-penda-blue-dark">Congratulations on making it to the work trial stage!</p>
            <p>
              A work trial is a full-day opportunity to work alongside our team at one of our branches, from
              9:00 AM – 5:00 PM. Please ensure you&apos;re available for the entire day.
            </p>
            <p>
              As part of our benefits, we reimburse <span className="font-medium text-foreground">KES 1,000</span>{" "}
              post-onboarding for any work trial attended, to cover transport, lunch, and other costs associated
              with the day.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input
              id="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Jane Wanjiru"
              autoComplete="name"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone number</Label>
            <div className="flex">
              <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground select-none">
                +254
              </span>
              <Input
                id="phone"
                required
                inputMode="numeric"
                value={phoneLocal}
                onChange={handlePhoneChange}
                placeholder="712 345 678"
                className={`rounded-l-none ${phoneLocal && !phoneValid ? "border-destructive focus-visible:ring-destructive" : ""}`}
                maxLength={9}
                aria-invalid={phoneLocal ? !phoneValid : undefined}
              />
            </div>
            {phoneLocal && !phoneValid ? (
              <p className="text-xs text-destructive">
                Must be 9 digits and start with 7 or 1 — e.g. <strong>712 345 678</strong> or <strong>112 345 678</strong>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Enter your 9-digit number starting with 7 or 1 — e.g. <strong>712 345 678</strong> or <strong>112 345 678</strong>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@example.com"
              autoComplete="email"
              className={email.trim() && !emailValid ? "border-destructive focus-visible:ring-destructive" : ""}
              aria-invalid={email.trim() ? !emailValid : undefined}
            />
            {email.trim() && !emailValid && (
              <p className="text-xs text-destructive">Enter a valid email address, e.g. jane@example.com.</p>
            )}
          </div>

          {identifyError && (
            <p className="text-sm text-destructive">{identifyError}</p>
          )}

          <Button
            type="submit"
            className="w-full bg-penda-blue hover:bg-penda-blue-dark"
            disabled={identifying || !name.trim() || !phoneValid || !emailValid}
          >
            {identifying ? "Looking up your record…" : "Continue"}
          </Button>
        </form>
      </FormShell>
    );
  }

  // ── Role selection step ───────────────────────────────────────────────────
  // Single dropdown lists unique cadres from live open roles. Dental triggers
  // a second dropdown for the specific sub-role (Dentist / COHO / Dental
  // Assistant). General vs Specialist is derived on our end from whether the
  // cadre matches an active SpecialtyConfig — candidates never see that split.
  if (step === "role") {
    const subRoleOptions = SPECIALIST_SUB_ROLES[selectedCadre];
    const canContinue = Boolean(selectedRole);
    return (
      <FormShell brand={BRAND}
        title="What role are you applying for?"
        subtitle={`Hi ${candidateName}, select the role that best matches your position.`}
      >
        <div className="space-y-5">
          <FormStepper step={2} total={3} label="Your role" />
          <div className="space-y-2">
            <Label htmlFor="role-select">Role type</Label>
            <select
              id="role-select"
              value={selectedCadre}
              onChange={(e) => {
                setSelectedCadre(e.target.value);
                setSubRole(""); // reset sub-role whenever primary changes
                setOtherRole("");
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-penda-blue/40 disabled:opacity-50"
            >
              <option value="" disabled>Select a role…</option>
              {availableCadres.length > 0
                ? availableCadres.map((cadre) => (
                    <option key={cadre} value={cadre}>{cadre}</option>
                  ))
                : /* Fallback while cadres are loading or unavailable */ [
                    "Clinical Officer", "Nurse", "Pharmacy Technician",
                    "Laboratory Technician", "Receptionist / Front Office",
                    "Dental", "Sonographer", "Other",
                  ].map((cadre) => (
                    <option key={cadre} value={cadre}>{cadre}</option>
                  ))
              }
            </select>
          </div>

          {selectedCadre === "Other" && (
            <div className="space-y-2">
              <Label htmlFor="other-role">Which role?</Label>
              <input
                id="other-role"
                value={otherRole}
                onChange={(e) => setOtherRole(e.target.value)}
                maxLength={60}
                placeholder="e.g. Cashier, Optometrist, Physiotherapist"
                className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-penda-blue/40"
              />
            </div>
          )}

          {/* Sub-role picker — shown for any cadre in SPECIALIST_SUB_ROLES */}
          {subRoleOptions && (
            <div className="space-y-2">
              <Label htmlFor="sub-role">Specific role</Label>
              <select
                id="sub-role"
                value={subRole}
                onChange={(e) => setSubRole(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-penda-blue/40"
              >
                <option value="" disabled>Select specific role…</option>
                {subRoleOptions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          )}

          <Button
            type="button"
            className="w-full bg-penda-blue hover:bg-penda-blue-dark"
            disabled={!canContinue}
            onClick={() => {
              setBranchId("");
              setDate("");
              setStep("schedule");
            }}
          >
            Continue
          </Button>
        </div>
      </FormShell>
    );
  }

  // ── Schedule step ─────────────────────────────────────────────────────────
  if (step === "schedule") {
    const selectedBranch = filteredBranches.find((b) => b.id === branchId);

    return (
      <FormShell brand={BRAND}
        title={rescheduling ? "Change your work trial" : "Choose your work trial"}
        subtitle={rescheduling
          ? `Hi ${candidateName}, select a new branch and date.`
          : `Hi ${candidateName}, please pick a branch and date below.`}
      >
        <form onSubmit={handleSchedule} className="space-y-6">
          {!rescheduling && <FormStepper step={3} total={3} label="Branch & date" />}
          {/* Role badge */}
          {selectedRole && (
            <div className="flex items-center gap-2 text-xs">
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-medium ${
                activeSpecialtyConfig
                  ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                  : "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300"
              }`}>
                {selectedRole}
              </span>
              <button
                type="button"
                className="text-muted-foreground underline text-xs"
                onClick={() => setStep("role")}
              >
                Change
              </button>
            </div>
          )}

          {/* Branch selector */}
          <div className="space-y-2">
            <Label>Choose a branch</Label>
            {filteredBranches.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No branches available right now. Contact{" "}
                <a className="text-penda-blue underline" href="mailto:careers@pendahealth.com">careers@pendahealth.com</a>.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredBranches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBranchId(b.id)}
                    className={`text-left rounded-lg border p-3 transition-colors ${
                      branchId === b.id
                        ? "border-penda-blue bg-penda-blue/5 ring-1 ring-penda-blue/30"
                        : "border-border hover:border-penda-blue/50"
                    }`}
                  >
                    <p className="font-medium text-sm">{b.name}</p>
                    {b.city && <p className="text-xs text-muted-foreground mt-0.5">{b.city}</p>}
                    {branchId === b.id && b.address && (
                      <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                        <MapPin className="h-3 w-3 mt-0.5 shrink-0 text-penda-blue" />
                        {b.address}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Full-day notice */}
          <div className="rounded-lg border-2 border-amber-400 bg-amber-50 dark:bg-amber-950 p-3 text-sm text-amber-900 dark:text-amber-100 space-y-0.5">
            <p className="font-semibold">This is a full-day event</p>
            <p>The work trial runs from <strong>9:00 AM to 5:00 PM</strong>. Please only book a date on which you are available for the entire day.</p>
          </div>

          {/* Date picker — only active once a branch is selected */}
          <div className="space-y-2">
            <Label>Preferred date</Label>
            {bookingClosed ? (
              <p className="rounded-lg border-2 border-amber-400 bg-amber-50 dark:bg-amber-950 p-3 text-sm text-amber-900 dark:text-amber-100">
                Work trial bookings are closed right now. Please contact{" "}
                <a href="mailto:careers@pendahealth.com" className="font-medium underline">
                  careers@pendahealth.com
                </a>{" "}
                to arrange a date.
              </p>
            ) : !branchId ? (
              <p className="text-sm text-muted-foreground italic">
                Select a branch above to see available dates.
              </p>
            ) : (
              <>
                <DatePickerCalendar
                  value={date}
                  onChange={setDate}
                  minDate={minDate}
                  maxDate={effectiveMaxDate ?? undefined}
                  allowedDays={allowedDayNumbers}
                  allowedDaysLabel={allowedDaysLabel}
                  placeholder={loadingAvailability ? "Checking availability…" : "Select a date"}
                  disabled={loadingAvailability}
                  bookedDates={bookedDates}
                />
                <p className="text-xs text-muted-foreground">
                  {allowedDayNumbers
                    ? `Available: ${activeSpecialtyConfig?.availableDays.join(", ") ?? "selected days"}${
                        effectiveMaxDate ? ` · through ${formatDateDisplay(effectiveMaxDate.toISOString().slice(0, 10))}` : ""
                      }`
                    : `Available from tomorrow · Monday – Saturday${
                        effectiveMaxDate ? ` · through ${formatDateDisplay(effectiveMaxDate.toISOString().slice(0, 10))}` : ""
                      }`}
                </p>
              </>
            )}
          </div>

          {/* Branch + date preview */}
          {selectedBranch && date && (
            <div className="rounded-lg border border-penda-blue/30 bg-penda-blue/5 p-3 text-sm space-y-1">
              <p className="font-medium text-penda-blue">Your selection</p>
              <p className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-penda-blue" />
                {selectedBranch.name}{selectedBranch.city ? `, ${selectedBranch.city}` : ""}
              </p>
              <p className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-penda-blue" />
                {formatDateDisplay(date)}
              </p>
            </div>
          )}

          {scheduleError && <p className="text-sm text-destructive">{scheduleError}</p>}

          <Button
            type="submit"
            className="w-full bg-penda-blue hover:bg-penda-blue-dark"
            disabled={scheduling || !branchId || !date || bookingClosed}
          >
            {scheduling
              ? (rescheduling ? "Updating…" : "Confirming…")
              : (rescheduling ? "Update my work trial" : "Confirm my work trial")}
          </Button>
        </form>
      </FormShell>
    );
  }

  // ── Confirmation ──────────────────────────────────────────────────────────
  return (
    <FormShell brand={BRAND} title="You're confirmed!" subtitle={`Great news, ${candidateName}`}>
      <div className="space-y-4">
        {/* Tick + date hero */}
        <div className="flex flex-col items-center gap-2 py-4">
          <CheckCircle2 className="h-14 w-14 text-penda-blue" />
          {confirmedDate && (
            <p className="text-lg font-semibold text-center">{formatDateDisplay(confirmedDate)}</p>
          )}
          <p className="text-sm font-medium text-penda-blue">9:00 AM – 5:00 PM (Full day)</p>
        </div>

        {/* Branch card */}
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div>
            <p className="font-semibold">{confirmedBranchName}</p>
            {confirmedBranchAddress && (
              <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-line">{confirmedBranchAddress}</p>
            )}
          </div>

          {confirmedMapPinUrl && (
            <a
              href={confirmedMapPinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 font-medium transition-colors"
            >
              <MapPin className="h-4 w-4" />
              Open in Google Maps
            </a>
          )}

          {confirmedBmName && (
            <div className="border-t border-border pt-3">
              <p className="text-xs text-muted-foreground font-medium mb-1">Your supervisor</p>
              <p className="text-sm font-medium">{confirmedBmName}</p>
              {confirmedBmPhone && (
                <a
                  href={`tel:${confirmedBmPhone}`}
                  className="inline-flex items-center gap-1 text-sm text-penda-blue mt-0.5"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {confirmedBmPhone}
                </a>
              )}
            </div>
          )}
        </div>

        {/* Reschedule option */}
        {canReschedule ? (
          <div className="rounded-lg border border-border p-3 text-sm space-y-2">
            <p className="text-muted-foreground">Need to change your date or branch?</p>
            <button
              type="button"
              onClick={() => {
                setRescheduling(true);
                setBranchId("");
                setDate("");
                setScheduleError(null);
                setStep("schedule");
              }}
              className="inline-flex items-center gap-1.5 text-penda-blue font-medium hover:underline text-sm"
            >
              <Calendar className="h-3.5 w-3.5" />
              Change date or branch
            </button>
          </div>
        ) : confirmedDate ? (
          <p className="text-xs text-muted-foreground text-center">
            Changes are no longer available — your trial is tomorrow or today.
            Contact <a className="text-penda-blue underline" href="mailto:careers@pendahealth.com">careers@pendahealth.com</a> for urgent issues.
          </p>
        ) : null}

        <FormMessage>
          <p className="text-sm">A confirmation email has been sent to you with all the details.</p>
        </FormMessage>
      </div>
    </FormShell>
  );
}

export default function WorkTrialRequestPage() {
  return <WorkTrialRequestForm />;
}
