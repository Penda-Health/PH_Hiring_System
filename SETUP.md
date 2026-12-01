# Setup Guide

This walks through provisioning everything the app needs: Airtable (data),
Supabase + Google OAuth (auth), and the `@penda.co.ke` domain restriction.
Make.com automation and the public JWT-token form routes are **not** covered
here yet — they're a later phase.

By the end you'll have a filled-in `.env.local` and a working Google sign-in
restricted to Penda Health staff.

---

## 1. Airtable

### 1.1 Create the base

1. Go to [airtable.com](https://airtable.com) and sign in (or create an account).
2. Click **+ Create a base** → **Start from scratch**.
3. Name it something like `Penda Hiring System`.
4. Delete the default "Table 1" that Airtable creates for you — the schema
   script will create all 11 tables itself. (If you'd rather keep it, that's
   fine too; the script only ever adds, it never deletes.)
5. Open the base, then go to **Help → API documentation** (or visit
   `airtable.com/api`) to find your **Base ID** — it starts with `app` and
   looks like `appXXXXXXXXXXXXXX`. Copy it into `AIRTABLE_BASE_ID` in
   `.env.local`.

### 1.2 Create a personal access token

1. Go to [airtable.com/create/tokens](https://airtable.com/create/tokens).
2. Click **Create new token**.
3. Name it `penda-hiring-system`.
4. Under **Scopes**, add:
   - `data.records:read`
   - `data.records:write`
   - `schema.bases:read`
   - `schema.bases:write`
5. Under **Access**, add the base you created in 1.1.
6. Click **Create token**, copy the value (starts with `pat`), and paste it
   into `AIRTABLE_API_KEY` in `.env.local`. You will not be able to see it
   again after closing this screen.

### 1.3 Build the schema and seed data

```bash
npm install
cp .env.local.example .env.local   # then fill in AIRTABLE_API_KEY / AIRTABLE_BASE_ID
npm run airtable:schema   # creates all 13 tables + fields
npm run airtable:seed     # populates them with the same mock data the app ships with
```

`airtable:schema` is safe to re-run — it skips tables that already exist and
only adds fields that are missing, so you can re-run it after pulling schema
changes. `airtable:seed` is **not** idempotent — running it twice will create
duplicate rows, since Airtable record IDs are generated fresh each run.

---

## 2. Google Cloud Console — OAuth client

You need a Google OAuth client so Supabase can run "Sign in with Google."

1. Go to [console.cloud.google.com](https://console.cloud.google.com).
2. Top-left project dropdown → **New Project**. Name it `Penda Hiring System`,
   click **Create**, then make sure it's selected in the project dropdown.
3. In the left sidebar: **APIs & Services → OAuth consent screen** (in newer
   Console UIs this lives under **Google Auth Platform → Audience**).
   - User Type: **External**, then **Publish the app** (Publishing status →
     **In production**, not "Testing" — Testing caps sign-in at ~100
     explicitly-added test users, which blocks every referee who isn't on
     that list). This client is reused below (Section 4.5) for referee
     identity verification via Google Identity Services, and referees are
     external people by definition — **Internal** would hard-block them at
     Google's own consent screen (`Error 403: org_internal`) before the app
     ever sees a token, with no way to fix it from our side. This is safe
     for staff login too: it's backstopped by the server-side domain check
     in Section 4 (a Supabase Auth Hook, not client-side JS), so an
     out-of-org Google account can complete the Google consent screen but
     still gets hard-rejected at token issuance. Publishing to production
     doesn't trigger Google's manual review here since GIS only requests
     basic `openid`/`email`/`profile` scopes, not sensitive ones.
   - App name: `Penda Hiring System`.
   - User support email: your email.
   - Developer contact: your email.
   - Click **Save and Continue** through Scopes and Test users (no changes
     needed) until you reach the summary, then **Back to Dashboard**.
4. Left sidebar: **APIs & Services → Credentials**.
5. Click **+ Create Credentials → OAuth client ID**.
   - Application type: **Web application**.
   - Name: `Penda Hiring System — Supabase`.
   - **Authorized redirect URIs** — add exactly one URL, the Supabase auth
     callback for your project:
     ```
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
     (You'll get `<your-project-ref>` in Section 3.1 — come back and add
     this URI once you have it if you're doing these steps in order.)
6. Click **Create**. A modal shows your **Client ID** and **Client Secret**.
   Copy both into `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`
   in `.env.local` (these are also pasted directly into Supabase in step
   3.3, not read by the Next.js app itself).

---

## 3. Supabase

### 3.1 Create the project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and sign in.
2. Click **New project**.
3. Pick an organization, name it `penda-hiring-system`, set a database
   password (save it somewhere — you won't need it for this app, but keep it
   for emergencies), pick a region close to Kenya (e.g. `eu-west-1` /
   London), and click **Create new project**. Wait ~2 minutes for
   provisioning.
4. Once it's ready, go to **Project Settings → API**.
   - Copy **Project URL** into `NEXT_PUBLIC_SUPABASE_URL`.
   - Copy **anon public** key into `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Copy **service_role** key into `SUPABASE_SERVICE_ROLE_KEY` (keep this
     secret — it bypasses row-level security and must never reach the
     browser).
5. Note your **project ref** (the subdomain in the Project URL, e.g. if the
   URL is `https://abcdefghij.supabase.co` the ref is `abcdefghij`). Go back
   to Google Cloud Console (Section 2, step 5) and make sure the redirect URI
   `https://abcdefghij.supabase.co/auth/v1/callback` is saved on the OAuth
   client.

### 3.2 Enable Google as an auth provider

1. In the Supabase dashboard: **Authentication → Providers**.
2. Find **Google** in the list and toggle it on.
3. Paste in the **Client ID** and **Client Secret** from Section 2, step 6.
4. Click **Save**.

### 3.3 Set the site URL and redirect URLs

1. **Authentication → URL Configuration**.
2. **Site URL**: `http://localhost:3000` for local dev (change to your
   production domain once deployed).
3. **Redirect URLs**: add `http://localhost:3000/**` (and your production
   domain's `/**` once deployed) so Supabase allows redirecting back into
   the app after sign-in.

---

## 4. Domain restriction (`@penda.co.ke` / `@pendahealth.com` only) — server-side

This is enforced with a Supabase **Auth Hook**, not client-side JavaScript,
so it can't be bypassed by someone editing the page or calling the API
directly.

1. In the Supabase dashboard: **Database → Functions** (or **SQL Editor** if
   you prefer running raw SQL).
2. Create a Postgres function that rejects sign-ins from outside the
   `penda.co.ke` / `pendahealth.com` domains. In the SQL Editor, run:

   ```sql
   create or replace function public.restrict_to_penda_domain(event jsonb)
   returns jsonb
   language plpgsql
   as $$
   declare
     user_email text := event->'claims'->>'email';
   begin
     if user_email is null
       or (user_email not ilike '%@penda.co.ke' and user_email not ilike '%@pendahealth.com') then
       raise exception 'Access restricted to Penda Health staff. Use your @penda.co.ke or @pendahealth.com Google account.';
     end if;
     return event;
   end;
   $$;

   -- Required: Supabase's auth service invokes hook functions as
   -- supabase_auth_admin, not as your own role. Without this grant the hook
   -- invocation itself fails (closed) and blocks every sign-in, even ones
   -- that should pass the domain check.
   grant execute
     on function public.restrict_to_penda_domain
     to supabase_auth_admin;

   revoke execute
     on function public.restrict_to_penda_domain
     from authenticated, anon, public;
   ```

3. Go to **Authentication → Hooks**.
4. Under **Custom Access Token**, select the
   `restrict_to_penda_domain` function and enable the hook.
5. Save.

With this enabled, an account outside `@penda.co.ke` / `@pendahealth.com`
that completes the OAuth handshake will have its session rejected at the
token-issuance step — before any app code runs. The app's client-side
sign-in flow should still catch the resulting auth error and show:

> "Access restricted to Penda Health staff. Use your @penda.co.ke or
> @pendahealth.com Google account."

then immediately call `supabase.auth.signOut()` to clear any partial
session, matching the behavior described in the app's auth requirements.

### 4.1 Default role on first sign-in

Superseded by section 4.6 below — the `profiles` table and its
`handle_new_user` trigger are now built; new sign-ins default to the
`contributor` role (the least-privileged of the four) and a
`recruitment_manager` promotes them from Settings > Users.

---

## 4.6 User roles, permissions, and profiles

The app has four permission tiers (`role` on the `profiles` table), distinct
from `job_title` (free text — what someone's actual title is, has no bearing
on access):

| Role | Who | Access |
|---|---|---|
| `recruitment_manager` | Mash — super admin | Everything: change roles, delete records, see all financials, manage Settings |
| `recruitment_user` | Samwel + future recruiters | Full pipeline management incl. offers; can archive, not delete; no role/Settings access |
| `contributor` | Hiring Managers, HRBPs, RMs, Director P&C | Read-only + form submission (IPS Gap, SO Requisition) + comments + reports; salary/offer values masked as "Confidential" everywhere |
| `branch_manager` | Medical centre branch managers | Scoped to their own branch's work trials/open roles only; no financial visibility; primarily acts via emailed token links (see section 4.5), UI login optional |

This is the only place real **data** (not just auth) lives in Postgres —
everything else stays in Airtable, per the architecture in this guide's
intro. `branch_id` on `profiles` stores a raw Airtable Branch record ID
(`recXXXX...`) as plain text — there's no Postgres `branches` table to
foreign-key against, so validity is checked at the app level only.

Run this once in the Supabase SQL Editor (**Database → SQL Editor**):

```sql
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  job_title text,
  phone text,
  role text not null default 'contributor'
    check (role in ('recruitment_manager', 'recruitment_user', 'contributor', 'branch_manager')),
  branch_id text,
  dashboard_default text not null default 'dashboard',
  email_notifications text not null default 'all'
    check (email_notifications in ('all', 'urgent', 'none')),
  avatar_initials text generated always as (
    upper(
      substring(coalesce(display_name, email) from 1 for 1) ||
      coalesce(substring(split_part(coalesce(display_name, ''), ' ', 2) from 1 for 1), '')
    )
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Avoids infinite recursion in RLS policies that need to check "is this
-- user a manager" against the same table they're applied to.
create or replace function public.is_recruitment_manager()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'recruitment_manager');
$$;

create policy profiles_select_own_or_manager
  on public.profiles for select
  using (auth.uid() = id or public.is_recruitment_manager());

create policy profiles_update_own_or_manager
  on public.profiles for update
  using (auth.uid() = id or public.is_recruitment_manager())
  with check (auth.uid() = id or public.is_recruitment_manager());

-- Field-level guard: only a recruitment_manager may change someone's role
-- or branch assignment, even though the row-level policy above lets people
-- update their own row (for display_name, job_title, phone, etc).
create or replace function public.guard_profile_role_branch_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null when this runs outside an authenticated request (e.g.
  -- the Supabase SQL Editor or a service-role connection) — that's the
  -- legitimate admin/bootstrap path, not a user trying to self-escalate, so
  -- it's exempted. The app's browser client always carries a real session,
  -- so auth.uid() is set there and this guard still applies in full.
  if (new.role is distinct from old.role or new.branch_id is distinct from old.branch_id)
    and auth.uid() is not null
    and not public.is_recruitment_manager() then
    raise exception 'Only a Recruitment Manager can change role or branch assignment.';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_guard_role_branch_change
  before update on public.profiles
  for each row execute function public.guard_profile_role_branch_change();

-- Auto-create a profile row on first sign-in, defaulting to the
-- least-privileged role. A recruitment_manager promotes people afterward
-- from Settings > Users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.email),
    'contributor'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

After running this, promote your own account to `recruitment_manager` once
(no UI for the very first manager, since Settings > Users requires being a
manager already):

```sql
update public.profiles set role = 'recruitment_manager' where email = 'your-email@penda.co.ke';
```

### What this gives you

- **`/profile`** — every signed-in user can view/edit their display name,
  job title, phone, default dashboard view, and email notification
  preference, plus a "Pending tasks" list (overdue work-trial scores, offers
  past deadline, referee chases >48h with no response, unconfirmed
  interviews) scoped to them via a case-insensitive name/email match against
  Airtable's free-text assignee fields (`WorkTrials.SUPERVISOR`,
  `Interviews.INTERVIEWERS`, `OpenRoles.RECRUITER`) — there's no foreign key
  from Airtable to a Supabase user, so this is a heuristic, not an exact
  join.
- **`/settings`** — recruitment_manager-only (enforced both in
  `src/middleware.ts` via `ROLE_ROUTES` and by the
  `profiles_guard_role_branch_change` trigger above). Lists every user with a
  role dropdown and, for `branch_manager`, a branch picker. Changing a role
  shows: "Changing this user's role will immediately affect what they can
  see and do in the system."
- **Salary masking** — `src/lib/permissions.ts`'s `maskSalary()` renders
  "Confidential" instead of real figures for `contributor` and
  `branch_manager`, applied in the offer cards and locum daily-rate
  displays.

---

## 4.7 IPS Meeting Board (`ips_meetings`, `ips_allocations`, `ips_meeting_notes`, `ips_board_editors`)

The recurring IPS staffing meeting (`/ips-meeting`) is the first feature
where Supabase holds new *operational* data, not just `profiles`, and the
first to use Supabase Realtime. Run this once in the Supabase SQL Editor,
after section 4.6's `profiles` table already exists (these tables reference
it):

```sql
-- Who, besides a recruitment_manager, can edit the IPS board — a
-- Google-Sheets-style shared editor list rather than a role tier.
create table public.ips_board_editors (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.ips_meetings (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid references public.profiles(id),
  -- Explicit link instead of inferring "the previous meeting" by date at
  -- carry-forward time, which would be ambiguous if two meetings share a date.
  previous_meeting_id uuid references public.ips_meetings(id),
  created_at timestamptz not null default now()
);

create index ips_meetings_date_idx on public.ips_meetings (meeting_date desc);

-- One row per role-slot-in-a-meeting (the unit an "allocation card" renders).
-- open_role_id / branch_id / candidate_id are plain text, no FK — they're
-- Airtable record ids, and Airtable (not Postgres) is the source of truth
-- for those entities, same as profiles.branch_id in section 4.6.
create table public.ips_allocations (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.ips_meetings(id) on delete cascade,
  open_role_id text not null,
  branch_id text not null,
  -- Snapshotted at creation time, not joined live, so a past meeting's
  -- grouping/priority doesn't shift if the title->group mapping or the
  -- Airtable role's priority changes later.
  role_group text not null,
  priority text not null,
  candidate_id text,
  note text,
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (meeting_id, open_role_id)
);

create index ips_allocations_meeting_idx on public.ips_allocations (meeting_id);
create index ips_allocations_branch_idx on public.ips_allocations (meeting_id, branch_id);

create table public.ips_meeting_notes (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.ips_meetings(id) on delete cascade,
  note_type text not null check (note_type in ('General', 'Action', 'Risk', 'Decision')),
  body text not null,
  resolved boolean not null default false,
  author_id uuid references public.profiles(id),
  -- Traceability when an unresolved Action/Risk note carries forward into a
  -- new meeting, so the UI can show "Carried from {date}" instead of
  -- presenting it as brand-new noise.
  carried_from_note_id uuid references public.ips_meeting_notes(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ips_meeting_notes_meeting_idx on public.ips_meeting_notes (meeting_id);

alter table public.ips_board_editors enable row level security;
alter table public.ips_meetings enable row level security;
alter table public.ips_allocations enable row level security;
alter table public.ips_meeting_notes enable row level security;

-- Mirrors is_recruitment_manager() in section 4.6, extended with the
-- shared-editor allow-list.
create or replace function public.is_ips_editor()
returns boolean
language sql
security definer
set search_path = public
as $$
  select public.is_recruitment_manager()
    or exists (select 1 from public.ips_board_editors where profile_id = auth.uid());
$$;

-- View: anyone with a profile row sees everything (no per-branch or
-- per-meeting visibility scoping today).
create policy ips_meetings_select_any_profile on public.ips_meetings for select
  using (exists (select 1 from public.profiles where id = auth.uid()));
create policy ips_allocations_select_any_profile on public.ips_allocations for select
  using (exists (select 1 from public.profiles where id = auth.uid()));
create policy ips_meeting_notes_select_any_profile on public.ips_meeting_notes for select
  using (exists (select 1 from public.profiles where id = auth.uid()));
create policy ips_board_editors_select_any_profile on public.ips_board_editors for select
  using (exists (select 1 from public.profiles where id = auth.uid()));

-- Edit: recruitment_manager or anyone on the shared editor list.
create policy ips_meetings_write_editor on public.ips_meetings for all
  using (public.is_ips_editor()) with check (public.is_ips_editor());
create policy ips_allocations_write_editor on public.ips_allocations for all
  using (public.is_ips_editor()) with check (public.is_ips_editor());
create policy ips_meeting_notes_write_editor on public.ips_meeting_notes for all
  using (public.is_ips_editor()) with check (public.is_ips_editor());

-- Managing the editor list itself is stricter than being an editor — an
-- editor must not be able to grant themselves or others access.
create policy ips_board_editors_write_manager on public.ips_board_editors for all
  using (public.is_recruitment_manager()) with check (public.is_recruitment_manager());

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger ips_allocations_touch_updated_at
  before update on public.ips_allocations
  for each row execute function public.touch_updated_at();

create trigger ips_meeting_notes_touch_updated_at
  before update on public.ips_meeting_notes
  for each row execute function public.touch_updated_at();

-- Creating a new meeting carries forward (a) allocations nobody filled yet
-- and (b) Action/Risk notes nobody resolved yet, from whichever meeting was
-- most recent. A single security-definer function keeps this atomic and
-- self-documenting, instead of a plain insert silently fanning out into
-- dozens of copied rows via a trigger.
create or replace function public.create_ips_meeting_with_carryforward(p_meeting_date date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_id uuid;
  v_new_id uuid;
begin
  if not public.is_ips_editor() then
    raise exception 'Only IPS board editors can create a new meeting.';
  end if;

  select id into v_prev_id from public.ips_meetings order by meeting_date desc, created_at desc limit 1;

  insert into public.ips_meetings (meeting_date, created_by, previous_meeting_id)
  values (p_meeting_date, auth.uid(), v_prev_id)
  returning id into v_new_id;

  if v_prev_id is not null then
    insert into public.ips_allocations (meeting_id, open_role_id, branch_id, role_group, priority, note, updated_by)
    select v_new_id, open_role_id, branch_id, role_group, priority, note, updated_by
    from public.ips_allocations
    where meeting_id = v_prev_id and candidate_id is null;

    insert into public.ips_meeting_notes (meeting_id, note_type, body, author_id, carried_from_note_id)
    select v_new_id, note_type, body, author_id, id
    from public.ips_meeting_notes
    where meeting_id = v_prev_id and note_type in ('Action', 'Risk') and resolved = false;
  end if;

  return v_new_id;
end;
$$;

grant execute on function public.create_ips_meeting_with_carryforward(date) to authenticated;

-- Lets Realtime push changes to subscribed clients. ips_board_editors is
-- deliberately excluded — access-list changes don't need to be live, and
-- this keeps the realtime surface off access-control data.
alter publication supabase_realtime add table public.ips_meetings;
alter publication supabase_realtime add table public.ips_allocations;
alter publication supabase_realtime add table public.ips_meeting_notes;
```

### What this gives you

- **`/ips-meeting`** — viewable by any signed-in user with a profile (same
  as `/dashboard`); editing (allocations, notes, creating a new meeting) is
  gated by `is_ips_editor()` — `recruitment_manager` always qualifies, plus
  anyone a manager has added to the shared editor list. The list itself is
  managed from a manager-only dialog on the page, not from `/settings`.
- Allocation cards and the three views (by role / by branch / priority-only)
  are derived from live `OpenRole` data in Airtable (via
  `src/lib/ips-role-groups.ts`'s `deriveIpsSlots()`), then persisted as
  `ips_allocations` rows scoped to one `ips_meetings` row at a time — there's
  no calendar-week concept, "this week" just means "the current open
  meeting."
- Realtime is wired in `src/lib/supabase/use-ips-realtime.ts` — this is the
  first feature in the app to use `supabase.channel()` /
  `postgres_changes`; nothing else in the codebase needs live multi-user
  sync today.

---

## 4.8 Deleted item archive (`deleted_items`)

A backstop audit trail for hard deletes against any Airtable-backed resource
(candidates, work trials, relievers, offers, etc.) — a snapshot of the record
is written here right before it's deleted from Airtable, so a manager can
manually reconstruct something that was deleted in error days later, even
after the 30-second "Undo" toast (`src/components/ui/undo-toast.tsx`) has
long expired. The toast is the primary undo path and never touches this
table at all — it just delays the Airtable delete by 30s and skips it
entirely if clicked. This table only ever fills in once that window has
already passed. Run this once in the Supabase SQL Editor, after section 4.6's
`profiles` table already exists:

```sql
create table public.deleted_items (
  id uuid primary key default gen_random_uuid(),
  -- The Airtable table name (e.g. "WorkTrials"), not the /api/* URL slug —
  -- see makeItemHandlers()'s DELETE handler in src/lib/airtable/route-handlers.ts.
  resource text not null,
  record_id text not null,
  -- The already-shaped app entity (post-fromAirtable), not raw Airtable
  -- fields, so reading this later doesn't also require each table's
  -- field-name mapping.
  snapshot jsonb not null,
  deleted_by uuid references public.profiles(id),
  deleted_at timestamptz not null default now()
);

create index deleted_items_resource_idx on public.deleted_items (resource, deleted_at desc);

alter table public.deleted_items enable row level security;

-- Only recruitment_manager can delete records in the first place
-- (canDeleteRecords() in src/lib/permissions.ts), so this mirrors that:
-- nobody else needs to read or write this table.
create policy deleted_items_manager_only on public.deleted_items for all
  using (public.is_recruitment_manager()) with check (public.is_recruitment_manager());
```

### What this gives you

- Every delete across all 11 Airtable-backed resources archives a snapshot
  here automatically — the write lives in the shared `DELETE` handler
  factory, not duplicated per resource.
- The archive write is best-effort: if Supabase is unreachable or not yet
  provisioned, the delete still goes through and the failure is just logged
  server-side, never surfaced to the user as a blocked delete.
- **Settings → Deleted items** (`recruitment_manager` only, same gate as the
  rest of `/settings`) lists everything deleted in the last 7 days —
  resource, a best-effort label, who deleted it, and when. Expanding a row
  shows the full JSON snapshot. There's still no one-click "restore" button:
  recovering a record means reading its snapshot here and re-creating it via
  the app (or `POST /api/<resource>`) by hand, same as the manual restore
  this table was built after — this just saves the trip to the Supabase
  table editor to find it.
- The 7-day window is a query-side filter (`deleted_at >= now() - 7 days`),
  not a retention/purge policy — rows older than 7 days still exist, they
  just stop showing up in the Settings list. Deliberately simple: this app
  has no cron/pg_cron set up anywhere yet, and the audit trail being a
  little larger than the UI window shows is harmless. Delete old rows by
  hand in the Supabase table editor if that ever needs tightening.

---

## 4.9 Expansion Tracker (`/expansion`)

A filtered view of the Open Roles Register scoped to branches flagged as
expansion branches (currently Kinoo and G44), with a special way of showing
whether a seat vacated by an internal move has a replacement raised yet.

New Airtable columns — added automatically by `npm run airtable:schema` (see
1.3), no manual Airtable setup needed:

- **Branches** table: **Expansion Branch** (checkbox) — flips a branch's
  roles into scope for `/expansion`. It's the flag that drives inclusion, not
  the branch name, so any future expansion branch just needs this checked;
  no code change required. G44 didn't exist as a branch yet, so
  `npm run airtable:add-expansion-branches` creates it as a placeholder row
  (name + region only, safe to re-run — it skips any branch name that already
  exists) until real branch details (manager, capacity, etc.) are known.
  Kinoo, on the other hand, turned out to already be a real branch (`BR-22`)
  with real open roles — it was just missing `Active`/`Expansion Branch`
  (both blank, which the app reads as unchecked), so it silently didn't
  appear anywhere, not just on `/expansion`. Fixed by setting both fields on
  its existing row rather than creating a duplicate. The lesson: a
  never-explicitly-set checkbox on a real branch is an easy way for it to
  disappear from every branch-filtered view in the app — the "+ New Branch"
  dialog below (which defaults `Active` to checked) exists partly to avoid
  this happening again.
- **Open Roles** table: **Replacement Requisition** (link to `Requisitions`)
  — set when an internally-filled expansion role's `Internal Fill` checkbox
  is on and someone links (or raises, via "+ Raise the replacement
  requisition" on the role) the requisition backfilling the seat that person
  vacated.

### Adding branches and roles

- **New role**: "+ Add Role" on `/expansion` is the same
  `NewOpenRoleDialog` used on Pipeline, just pre-scoped to the expansion
  branches so the branch dropdown doesn't need hunting through the full
  list. No separate creation path — expansion roles are ordinary Open Roles,
  just linked to a branch that's flagged `Expansion Branch`.
- **New branch**: "+ New Branch" on `/expansion`
  (`src/components/branches/new-branch-dialog.tsx`) creates a `Branches` row
  via the existing `POST /api/branches` route — no backend change was needed,
  since that route already validated/accepted everything a branch needs.
  Pre-checks `Expansion Branch` (and `Active`) since it's launched from the
  Expansion Tracker. `createBranch`/`updateBranch` live in
  `recruitment-context.tsx` alongside the other resource mutators.
- A role can legitimately be linked to **more than one branch** at once
  (geographically clustered roles with split headcount — `Location` reads
  "Multiple Locations" for these). `OpenRole.branchId` only ever captures the
  *first* linked branch; anything that needs to check branch membership
  (like `/expansion`'s scoping) uses `OpenRole.branchIds` (the full link
  list, via `roleBranchIds()`/`isExpansionRole()` in
  `expansion-helpers.ts`) instead, or it will silently miss roles whenever
  the branch it cares about isn't first in the Airtable link order.

### How replacement status is derived

Deliberately **not** a manually-set status field, to avoid it drifting out
of sync with reality. `resolveReplacementStatus()`
(`src/lib/expansion-helpers.ts`) computes it live, every render, from:

1. Whether the role is internally filled at all (`Internal Fill` checkbox) —
   if not, there's nothing to derive; the badge shows nothing.
2. If internally filled but no requisition is linked yet → **Needs
   Replacement**.
3. Once linked, the linked requisition's own `status` → **Pending Approval**
   / **Approved** / **Rejected**.
4. Once that requisition is `Converted to Open Role`, the resulting backfill
   `Open Role`'s own headcount (`headcountRemaining()`) → **In Pipeline**
   (still short) or **Backfilled** (fully filled).

`ReplacementStatusBadge` and `FillTypeBadge`
(`src/components/roles/`) render this and the Internal/External/Unfilled
split; `ReplacementRequisitionPicker` is the shared widget (used by both the
role dialog and the pipeline breakdown panel, same convention as the rest of
the internal-fill UI) for linking an existing eligible requisition or
jumping to `/requisitions/new/ips` or `/requisitions/new/so` with a
`linkRoleId` query param — submitting that form auto-links the new
requisition back to the role and returns to `/expansion`.

---

## 4.5 Public forms (work-trial branch selection, BM feedback, referee check)

Three no-login forms exist so far, all token-protected instead of behind
Supabase auth (see `src/middleware.ts`, which exempts them):

- `/work-trial?token=...` — candidate picks a branch + date once they reach
  the Work Trial stage.
- `/bm-feedback?token=...` — the branch manager confirms arrival and, if the
  candidate showed up, submits the work-trial score.
- `/referee?token=...` — a referee submits their reference check, scoped to
  one candidate and one of that check's 2-4 referee slots
  (`refereeNum: 1 | 2 | 3 | 4`).

These forms read/write the existing `Work Trials` and `Reference Checks`
Airtable tables the rest of the app uses — there's no separate database for
forms.

The IPS Gap and SO Requisition forms (`/requisitions/new/ips`,
`/requisitions/new/so`) are login-required guided forms, not public/token
forms — they live under the normal `(dashboard)` route group and inherit the
existing Supabase auth gate, so they needed no middleware changes. They write
to the same `Requisitions` table as the existing quick-add dialog, via
`useRecruitmentData().createRequisition`.

### 4.5.1 Environment variables

Add to `.env.local` (and to Vercel's Production env vars):

```
PUBLIC_FORM_JWT_SECRET=   # already set — openssl rand -base64 48
FORMS_ISSUE_SECRET=       # already set — openssl rand -base64 48
NEXT_PUBLIC_APP_URL=      # your deployed URL, e.g. https://ph-hiring-system.vercel.app
```

`FORMS_ISSUE_SECRET` is the bearer token Airtable's automation uses to call
`/api/forms/issue-link` and get back a signed link — it never sees
`PUBLIC_FORM_JWT_SECRET` directly.

### 4.5.2 Wire the "send work-trial link" automation in Airtable

1. In the Airtable base, go to **Automations → Create automation**.
2. Trigger: **When a record matches conditions**, table `Candidates`,
   condition `Stage = Work Trial`.
3. Action 1: **Run a script** —
   ```javascript
   let candidate = input.config(); // pass Candidate record via input variables
   let workTrial = /* the linked Work Trials record for this candidate —
     create it first if your process doesn't already create one when a
     candidate reaches Work Trial stage */;

   let response = await fetch("https://YOUR_APP_URL/api/forms/issue-link", {
     method: "POST",
     headers: {
       "Content-Type": "application/json",
       "Authorization": "Bearer YOUR_FORMS_ISSUE_SECRET",
     },
     body: JSON.stringify({ type: "work-trial", workTrialId: workTrial.id }),
   });
   let { url } = await response.json();
   output.set("link", url);
   ```
4. Action 2: **Send email** (Airtable's native email action) to the
   candidate's email field, with a body like:

   > Hi {{Name}}, you've moved forward to the work trial stage for the
   > {{Role}} role at Penda Health! Please select your preferred branch and
   > date here: {{link}}

5. Repeat the same pattern for the branch-manager feedback link, triggered
   off the work trial's date (e.g. "the morning of Trial Date") with
   `type: "bm-feedback"` and the BM's email instead.
6. Referee links need **4 separate automations**, one per referee slot
   (`Referee{1,2,3,4} *` field blocks), each triggered on `Reference Checks`
   record **"When a record matches conditions"**, restricted (in the
   trigger's own field-watch setting) to fire only on a change to
   **`Referee{n} Send Requested At`** — nothing else. Conditions for
   automation N:
   - `Referee{n} Name` is not empty
   - `Referee{n} Email` is not empty
   - `Referee{n} Email Sent` is unchecked
   - `Initiated At` is not empty

   `Send Requested At` is a write-only signal the app bumps to "now"
   (date+time, GMT) every time it wants this slot's invite sent — on first
   initiation and on every manual resend (`ResendRefereeDialog`) — and it is
   *always* a fresh value, never a repeat. This is deliberate: Airtable's
   "matches conditions" trigger only fires on the transition from
   *not*-matching to matching, never on an edit that leaves a
   still-matching record matching — so watching `Initiated At`/`Email`/
   `Phone` directly (an earlier version of this automation did) silently
   stopped firing for any record that already satisfied the conditions,
   which is why resends and even some first-sends never went out. Pairing a
   field that changes on every send-request with a `Referee{n} Email Sent`
   condition that the app always clears first guarantees a genuine non-match
   → match transition each time, so the trigger reliably fires on every
   intended send without re-firing on unrelated edits (e.g. a TA fixing a
   typo'd name, which never touches `Send Requested At`).

   Because this trigger ignores record creation entirely, a check's first
   invite must also come from an *update*, never the create call itself — a
   TA-added record (see §4.5.6) is created without `Initiated At`, then
   immediately updated to set it (together with `Send Requested At` for
   every named referee), which is what actually fires these automations. A
   candidate-submitted record is created with `Initiated At` blank by
   design and only gets both fields set later, once a TA reviews and
   verifies it (`verifyAndInitiateReferenceCheck`) — that's already a
   genuine update, so no split is needed there.

   Action chain for each automation: a scripting step that mints the link,
   then a step that actually sends the email (Airtable's native email
   action only fires once per automation run, so this needs a Gmail/
   SendGrid-style API call rather than a native "Send email" action after
   the script step), then an **Update record** step setting
   `Referee{n} Email Sent` to checked — without that last step, sent
   invites never show as sent and `Email Sent` never re-blocks a repeat
   trigger.
   ```javascript
   let record = input.config(); // the Reference Checks record
   let n = /* 1-4 — this automation's referee slot */;
   let response = await fetch("https://YOUR_APP_URL/api/forms/issue-link", {
     method: "POST",
     headers: { "Content-Type": "application/json", "Authorization": "Bearer YOUR_FORMS_ISSUE_SECRET" },
     body: JSON.stringify({ type: "referee", refCheckId: record.id, refereeNum: n }),
   });
   let { url } = await response.json();
   // Send email to record[`Referee${n} Email`] with `url` here, then let the
   // automation's own "Update record" action check Referee{n} Email Sent —
   // don't set it from the script, so a failed send leaves it unchecked.
   ```
   A record is still considered done — `Status = "Ready for Offer"`, which
   auto-advances the candidate's `Stage` to `Offer` — the moment any 2 of
   however many referees have responded, so a 3rd/4th referee left
   unresponded never blocks anything.

To test without waiting on a real automation run, mint a link manually:

```
node scripts/generate-form-link.js --type work-trial --work-trial-id recXXXXXXXXXXXXXX
node scripts/generate-form-link.js --type referee --ref-check-id recXXXXXXXXXXXXXX --referee-num 1
node scripts/generate-form-link.js --type reference-check-request --candidate-id recXXXXXXXXXXXXXX
```

### What's deferred

Per the original forms spec, these are intentionally not built yet: actual
Gmail/SMS sending (Airtable's native "Send email" action covers this for
now), and a `/forms/test` dev harness.

### 4.5.3a Work-trial booking: the role in emails and Google Chat

The candidate's role is saved in the Work Trial's **`Specialty`** field
(plain text), never in `Role`, which is empty for self-booked candidates.
It holds the cadre ("Nurse", "Clinical Officer"), a specialist sub-role
("Dentist", "Sonographer Incharge"), or, when the candidate picked Other
and typed their role, `Other: <what they typed>` (e.g. `Other: Cashier`).
The booking form always lists the core cadres, so "Other" is the exception.

- **BM booking email:** insert `{Specialty}` for the cadre line and subject.
- **"New Work Trial Booked" Google Chat message (Worktrial Bot):** the
  automation must read the field's *value*. Messages showing a literal
  "Role: Specialty" mean the script typed the field name instead. Use
  this script (input variable `recordId` = the trigger record's ID; same
  trigger as the BM booking email):

  ```javascript
  let { recordId } = input.config();
  let table = base.getTable("Work Trials");
  let r = await table.selectRecordAsync(recordId);
  if (!r) throw new Error("Work trial not found: " + recordId);
  const val = (f) => r.getCellValueAsString(f).trim() || "—";
  let text =
    "📅 *New Work Trial Booked*\n" +
    `*Candidate:* ${val("Candidate Name")}\n` +
    `*Phone:* ${val("Candidate Phone")}\n` +
    `*Branch:* ${val("Branch Name")}\n` +
    `*Date:* ${val("Date")}\n` +
    `*Role:* ${val("Specialty")}`;
  let res = await fetch("PASTE_THE_GOOGLE_CHAT_WEBHOOK_URL_HERE", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error("Google Chat webhook failed: " + res.status + " " + (await res.text()));
  ```

  The final `throw` marks the run as failed in run history, so Airtable's
  failure notification reaches the automation owner.

### 4.5.4 Work-trial form: online vs. uploaded

On `/bm-feedback`, after picking BM/In-Charge, the submitter chooses **Fill
out online** (the original flow — six detailed write-ups, 150+ characters
each — lowered from 250 to reduce padding and abandonment) or **Upload a
completed form** (paper/PDF form already filled out). The upload path still
requires the three numeric scores (scored identically — same weighted
formula, same auto-fail rule, same Pass/Fail), but replaces the six detailed
fields with one shorter "Overall Recommendation" (100+ characters) plus the
uploaded file itself.

Two new fields on the `Work Trials` table back this — added automatically by
`npm run airtable:schema` (see 1.3), no manual Airtable setup needed:

- **Submission Method** (single select: `Online` / `Uploaded`) — set by
  `submitScores`/`submitUploadedScores` in `bm-feedback-form.ts` and read by
  `generateWorkTrialReportPdf` (`src/lib/reports/work-trial-report-pdf.ts`) to
  pick a report layout. Trials submitted before this field was wired up read
  as blank; the report falls back to inferring the method from whether an
  uploaded file is present.
- **Uploaded Form** (attachment)

The uploaded file is sent straight to Airtable's attachment-upload endpoint
(`content.airtable.com`, see `uploadAttachment()` in
`src/lib/airtable/client.ts`) as base64 — no separate file host is needed,
and the existing `data.records:write` PAT scope from 1.2 already covers it.
Max file size is 10MB; PDF/JPG/PNG only.

The attachment is uploaded **before** the scores/`Form Submitted At` are
written, deliberately — an earlier version did this the other way round, so
a failed attachment upload (network blip, Airtable hiccup) still left the
trial looking fully and successfully submitted, with no attachment and no
record anything went wrong. If the attachment step fails now, the whole
submission fails and the BM/Incharge sees a real error to retry, instead of
a record that silently has scores but no source document.

### 4.5.5 Autosave / draft resume on the BM feedback form

`/bm-feedback` autosaves the role choice, scores, and written comments to
the browser's `localStorage` (debounced ~500ms) while the BM/In-Charge is on
the method, scoring, feedback, or upload step — see
`src/lib/forms/bm-feedback-draft.ts`. If they close the tab or lose
connection mid-fill and reopen the same link, the form restores where they
left off and shows a "we restored what you filled in last time" banner with
a "Start over" option.

This is purely client-side (keyed by the form token, no new Airtable/Supabase
field) — nothing to configure. It doesn't follow the BM across devices, and
the uploaded file itself can't be restored (File objects aren't
serialisable), so the upload step's file input always needs re-attaching
after a restore. The draft is cleared automatically once the assessment is
actually submitted, or if the link is reopened after someone else already
submitted/approved it.

### 4.5.6 Reference checks: two initiation paths, Google verification, status, and automations

**Two ways a reference check gets started:**

- **TA-added** (`NewReferenceCheckDialog`, existing) — a Recruitment
  User/Manager types 2-4 referees' name/email/phone directly on
  `/reference-checks` (an "Add referee" control appears up to 4; a "remove"
  control on each row down to 2). The record is created already
  `source: "TA Added"`, `status: "Awaiting Responses"`, `verifiedAt`/
  `verifiedBy` set immediately (self-verified by construction — a staff
  member typed it in). `initiatedAt` is deliberately left out of that same
  create call and set by an immediate follow-up update instead — the
  referee-link automations ignore record creation (see §4.5.2 step 6), so
  without that follow-up update this path's first invite would never fire.
- **Candidate self-serve** (`/reference-check-request?token=...`, new) —
  the candidate fills in 2-4 of their own referees' details (same add/remove
  UI as the TA path). This creates the record as
  `source: "Candidate Submitted"`, `status: "Awaiting Verification"`,
  `initiatedAt: null` — **no referee emails go out yet**.
  It sits in the "Awaiting verification" queue at the top of
  `/reference-checks` until a TA opens **Verify & send**
  (`VerifyReferenceCheckDialog`), corrects any typos (and can add/remove
  referees before sending), and confirms. That action is what sets
  `verifiedAt`/`verifiedBy`/`initiatedAt` and flips `status` to
  `"Awaiting Responses"` — the moment that actually triggers the
  referee-link email (see the corrected §4.5.2 step 6 above).

  A referee can only be **added**, never **removed**, once a check has been
  initiated (`EditReferenceCheckDialog`) — e.g. adding a backup referee
  because the original two have gone unresponsive — since removing one that
  may already hold a real response would silently discard it.

  Mint this link the same way as the other public forms —
  `POST /api/forms/issue-link` with `{ "type": "reference-check-request",
  "candidateId": "recXXXX..." }` — typically from an Airtable automation
  triggered off `Candidates.Stage = "Reference Check"`, same recipe as
  §4.5.2. The token is valid 30 days.

**Status field.** `Reference Checks.Status` is server-written only (never
edited by hand) and drives the verification queue, the card's badge, and
every automation below:

| Status | Meaning |
|---|---|
| `Awaiting Verification` | Candidate-submitted, not yet reviewed by a TA. |
| `Awaiting Responses` | Sent to all referees (2-4 of them); 0 have responded. |
| `1 Referee In` | Exactly one referee has responded. |
| `Ready for Offer` | At least 2 referees have responded — the check is done regardless of how many referees were sent a link (a 3rd/4th referee left unresponded never blocks this). The candidate's `Stage` is auto-advanced to `Offer` the moment this is reached — guarded to only fire if the candidate is still on `Reference Check`, so it never overwrites a stage a recruiter already changed by hand. |

**Referee form (`/referee`).** A 4-step wizard (intro/landing screen, then
verify → relationship & ratings → feedback & character → recommendation),
matching Penda's redesigned reference-check mockup. Two things worth
knowing when reading the data:

- `Reference Checks.Referee{1-4} Would Rehire` is a `singleSelect` field
  whose choices are **not** purely additive across this redesign: the
  original 3 options (`Yes, without hesitation`, `Yes, with some
  reservations`, `No, I would not recommend them`) are kept in the field's
  choice list for historical records, but the form now only ever offers
  and writes the new 4-option set (`Yes, without hesitation`, `Yes, with
  reservations`, `No`, `Unsure`). The old 3 are legal-but-deprecated —
  never removed, since that would orphan already-submitted records.
- The old two-field `Referee{1-4} Strength Example` /
  `Referee{1-4} Development Areas` pair is likewise kept for history only.
  New submissions write one merged `Referee{1-4} Strengths And
  Development` field instead. The PDF report and AI insights generator
  both fall back to the old two fields when the new one is empty, so
  pre-redesign records still render correctly.
- `Referee3 *`/`Referee4 *` are additive fields from the variable-referee-
  count change — a 2-referee check simply leaves them blank. The app reads
  the whole `Referee1`-`Referee4` block into one `referees: RefereeStatus[]`
  array (dropping unused trailing slots by blank name), so historical
  2-referee records read back and render exactly as before.
- The character/compliance block (honesty concerns, compliance incidents,
  license standing) — the latter two are asked only when the candidate's
  `Segment` is `IPS` (clinical roles); Support Office referees never see
  them.

**Referee identity verification (Google Sign-In).** `/referee` requires the
person filling it in to sign in with a Google account via **Google
Identity Services** (client-side, `accounts.google.com/gsi/client`) before
the form unlocks — this is deliberately a separate mechanism from staff
Supabase login, since referees are external people and the Supabase
Postgres Auth Hook (Section 4) hard-rejects any email outside
`@penda.co.ke`/`@pendahealth.com`. The ID token is verified server-side
against Google's JWKS (`src/lib/forms/google-verify.ts`) and the resulting
email is compared, case-insensitively, against the email on file for that
referee slot. On a mismatch the referee sees both emails plainly and can
try a different account, or email `careers@pendahealth.com`.

For legitimate mismatches (e.g. a referee has a personal Gmail on file but
signs in with a work Google account), a Recruitment User/Manager can
manually clear it from the referee's card on `/reference-checks` — **"Mark
verified anyway"** — which stamps `Referee{1-4} Google Verified Override
By` with their name and unblocks that referee's already-submitted answers
without requiring a resubmission.

**Referee link expiry.** Referee links have no built-in expiry, because
late referees kept hitting dead 14-day links. Links sent before this change
still work, even if their old 14 days have passed. Instead, each check has
an optional **Link Expires On** date (`Reference Checks` table, added by
`npm run airtable:schema`) that staff set or clear from the reference check
card ("Set expiry" / "Change" / "No expiry"). It's the last day the links
work, inclusive, in Nairobi time. Blank means they never expire. The server
checks it on every use of a link, so changing it also applies to links that
were already emailed.

New env var:

```
NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID=   # same value as GOOGLE_OAUTH_CLIENT_ID (Section 2), just exposed to the browser
```

This reuses the **same** OAuth client created in Section 2 for Supabase —
no second client needed — but Google Identity Services checks the
requesting page's origin, not just the redirect URI Supabase uses. Add your
app's origin under **APIs & Services → Credentials → (your OAuth client) →
Authorized JavaScript origins** (a different field from the **Authorized
redirect URIs** already set for Supabase):

```
https://YOUR_APP_URL
```

(and `http://localhost:3000` for local dev).

This only works at all if the OAuth consent screen is **External** and
**published** (Section 2) — an **Internal** consent screen rejects every
referee outright with `Error 403: org_internal`, since that's a Google
Workspace-level block on the consent screen itself, not something this
app's code can see or work around. Also note GIS only authenticates people
who *have* a Google Account — one can be registered to a non-Gmail address
(Yahoo, Outlook, etc.), but a referee with no Google Account at all can't
complete this step no matter what; that's what the "Mark verified anyway"
TA override above is for.

**Referee identity verification (Yahoo Sign-In).** Most Yahoo Mail users
don't have a Google Account, so `/referee` auto-detects the referee's email
domain (`src/lib/forms/email-provider.ts`) and swaps in a real **"Sign in
with Yahoo"** flow for Yahoo-family addresses (`yahoo.com` and its regional
variants, `ymail.com`, `rocketmail.com`) instead of showing a Google button
that referee could never complete. Any other domain still gets Google
Sign-In, unchanged — this is additive, not a replacement.

Unlike Google Identity Services (a client-side popup SDK), Yahoo only
supports a classic OAuth 2.0 Authorization Code flow: the referee is
redirected to `login.yahoo.com`, and on success Yahoo redirects back with a
`code` this app exchanges server-side for an ID token
(`src/lib/forms/yahoo-verify.ts`), verified against Yahoo's own JWKS. The
referee's own signed form token doubles as the OAuth `state` param, so no
extra session storage is needed to survive the redirect round-trip. The
verified email is compared against the email on file exactly like the
Google flow, and reuses the same `Referee{1-4} Google Verified` /
`Google Verified Email` Airtable fields and the same "Mark verified
anyway" override — which provider actually ran is re-derived from the
verified email's domain when needed (PDF report, etc.), not stored
separately.

To enable it, register an app at the
[Yahoo Developer Network](https://developer.yahoo.com/apps/) (a free,
separate signup from your Yahoo Mail account if you don't already have
one):

1. **Create an App**, fill in an **Application Name** (anything —
   referees never see it) and **Homepage URL** (`https://YOUR_APP_URL`).
2. Under **Redirect URI(s)**, add exactly:
   ```
   https://YOUR_APP_URL/api/public/referee/verify-yahoo/callback
   ```
   (and `http://localhost:3000/api/public/referee/verify-yahoo/callback`
   for local dev — the form takes multiple redirect URIs on one app).
3. Under **OAuth Client Type**, choose **Confidential Client** ("choose
   for traditional web apps") — **not** Public Client. This app exchanges
   the code for tokens server-side using a client secret (HTTP Basic
   auth); Public Client skips issuing/using a secret and expects a PKCE
   flow this app doesn't implement, so Public Client will not work here.
4. Under **API Permissions → OpenID Connect Permissions**, check
   **Email** ("Access to email address and verified status" — this
   grants the `openid` + `email` scopes this app requests). Leave
   Profile and everything else unchecked; we don't read them.
5. **Create App**, then copy the **Client ID** and **Client Secret** it
   generates. (Changing OAuth Client Type after creation regenerates
   these — grab them fresh once Confidential Client is selected.)

New env vars:

```
NEXT_PUBLIC_YAHOO_OAUTH_CLIENT_ID=   # the Client ID from the Yahoo app above — public, sent to the browser
YAHOO_OAUTH_CLIENT_SECRET=           # the Client Secret — server-only, used in the code-for-token exchange
```

Without these, `/referee` degrades gracefully: a Yahoo-domain referee sees
a plain "Yahoo verification isn't configured yet" message instead of a
broken button, and can still be unblocked via the "Mark verified anyway"
TA override once they've responded.

**PDF report.** Once at least one referee has responded, a Recruitment
User/Manager can download a Penda-branded PDF from the card
(`GET /api/reference-checks/[id]/report`, dashboard-only). Page 1 covers the
candidate, the human-set status/outcome, and (see below) an AI insights
section; each of the check's 2-4 referees then gets their own page —
relationship (and whether
they directly supervised the candidate), employment period, all 5 rating
categories (technical, reliability, teamwork, problem solving,
adaptability), would-rehire, overall recommendation score, strengths and
areas for development, how they handle pressure/conflict, honesty/integrity
concerns (plus compliance incidents and license standing for clinical
roles), notes, and whether that referee's identity was Google-verified or
manually overridden. A referee who hasn't responded yet gets a plain
"hasn't responded" placeholder section
rather than being omitted, same "show it's missing rather than hide it"
convention as the work-trial report.

**AI insights layer (page 1, dashboard card, and Penny).**
`src/lib/ai/reference-check-summary.ts` calls the same AI provider setup as
Penny (§7 — defaults to Groq's GPT-OSS 120B) to produce a genuine analysis, not
just a one-line summary: an overall recommendation status, a plain-English
summary, a recommendation score and overall score (both 1–5), a confidence
score (0–100%, capped at 60% until every referee who was sent a link has
responded), key strengths, areas of concern, a note on how consistent the
referees were with each other, suggested follow-up questions for the
hiring manager, and a one-line takeaway per referee (`refereeTakeaways`,
index-aligned with the check's `referees` array). This is a supplement to
the human-set outcome dropdown, never a replacement.

Unlike Penny's aggregate/PII-free default (§7), this analysis is a deliberate,
scoped exception: it includes the candidate's and referees' real names so
the model can write a coherent, specific summary (e.g. "both referees
independently praised Dennis's...") instead of a generic one — product
decision, not an oversight. The result is generated once and persisted to
Airtable (`Reference Checks` table, `AI Overall Status` through
`AI Generated At` — provisioned automatically by `npm run airtable:schema`),
then reused everywhere rather than regenerated per surface: the PDF, the
"AI Insights" block on the dashboard card (with a refresh button, Recruitment
User/Manager only, calling `POST /api/reference-checks/[id]/ai-insights`),
and Penny's chat context (`refCheckDetails[].aiInsights` in
`src/lib/ai/build-context.ts`) all read the same stored object. Generation
also happens automatically, once, the first time anyone downloads a report
for a check that doesn't have insights yet. If the provider call fails or
isn't configured, generation is silently skipped and the rest of the report
still generates — no separate setup step needed beyond §7.

**Airtable automations to configure** (same "Run a script → Send email"
shape as §4.5.2/§4.5.3; all key off `Reference Checks` fields):

1. **24h no-response reminder.** Trigger: *At a scheduled time* (daily).
   Find records where `Initiated At` is ≤24h ago, the referee hasn't
   responded (`Referee{1-4} Responded` unchecked), and that referee's
   `Referee{1-4} Reminder 24h Sent` is unchecked. Action: **Run a script**
   calling `POST /api/forms/get-link` (same route the dashboard's copy-link
   button uses) with `{ "type": "referee", "refCheckId": input.config().recordId,
   "refereeNum": 1 }` to fetch that referee's existing link, then **Send
   email** a reminder, then check `Referee1 Reminder 24h Sent`. Build the
   automation once and duplicate it for each populated referee slot —
   `refereeNum: 2`/`Referee2 Reminder 24h Sent`, and `3`/`4` when that check
   actually has a 3rd/4th referee (skip the slot when its name field is
   blank rather than erroring) — same "run it once per slot" pattern as
   §4.5.2 step 6.
2. **Notify TA on candidate submission.** Trigger: *When a record matches
   conditions*, `Status = "Awaiting Verification"` (record created or
   updated). Send to the TA team's shared inbox/Slack email, linking to
   `/reference-checks` (the verification queue is always shown first on
   that page).
3. **Notify recruiter on referee response.** Trigger: *When a record
   matches conditions*, `Referee1 Responded = checked` **or**
   `Referee2 Responded = checked` **or** `Referee3 Responded = checked`
   **or** `Referee4 Responded = checked` (build as separate automations, one
   per field — Airtable's OR conditions across a single trigger are
   limited). Send to the candidate's assigned recruiter
   (`Candidates.Recruiter` lookup), noting which referee responded and,
   when `Status` is now `"Ready for Offer"`, that the candidate has cleared
   2 referees and moved to Offer (regardless of whether every referee sent
   a link has answered yet).
4. **Notify Google Chat when a check reaches Ready for Offer.** Trigger:
   *When a record matches conditions*, table `Reference Checks`, condition
   `Status` **is** `"Ready for Offer"`. Google Chat has no native Airtable
   action, so the action is **Run a script** posting to a Google Chat
   space's incoming webhook URL (Space → Apps & integrations → Webhooks →
   name it, e.g. "Reference Checks" — the URL it gives you is the secret,
   paste it straight into the script below, nothing app-side to configure):

   ```js
   // Input variable: recordId — map it to the trigger step's Reference
   // Checks record ID. Re-fetching the record here (rather than mapping
   // individual field inputs) sidesteps a common Airtable scripting trap:
   // input variables built from a linked-record field (Candidate) come
   // through as an array/object, not the plain text a chat message needs.
   let table = base.getTable("Reference Checks");
   let record = await table.selectRecordAsync(input.config().recordId);

   // Belt-and-braces: the trigger condition already guarantees this, but
   // don't let a delayed/retried run post a stale notification if the
   // status has since changed.
   if (record.getCellValueAsString("Status") !== "Ready for Offer") {
     return;
   }

   let webhookUrl = "PASTE_THE_GOOGLE_CHAT_WEBHOOK_URL_HERE";
   let message = {
     text:
       "🟢 Reference Check Ready for Offer\n" +
       `Candidate: ${record.getCellValueAsString("Candidate")}\n` +
       `Ref ID: ${record.getCellValueAsString("Ref ID")}\n` +
       "Both required referees have responded — ready to review and extend an offer.",
   };

   let res = await fetch(webhookUrl, {
     method: "POST",
     headers: { "Content-Type": "application/json; charset=UTF-8" },
     body: JSON.stringify(message),
   });
   if (!res.ok) {
     console.error("Google Chat webhook failed:", res.status, await res.text());
   }
   ```

   **If this silently doesn't fire for real candidates**, check (in this
   order) rather than guessing:
   1. The automation's **Run history** tab — zero runs means the trigger
      never fired (config problem, points 2-4 below); a run that shows an
      error means the trigger is fine and the script/action is the problem
      (point 5).
   2. The automation is actually toggled **on** (top-right of its editor) —
      easy to leave off after testing.
   3. The trigger is *When a record matches conditions*, not *When a record
      is created* — a Reference Check record is created with
      `Status = "Awaiting Verification"`, long before it can ever reach
      `"Ready for Offer"`, so a create-trigger will never see this
      transition even though a one-off manual test (editing the field by
      hand right after creating the test record) can make it look like it
      works.
   4. The condition still points at a live option — if `"Ready for Offer"`
      was ever deleted and re-added to the `Status` field (even with
      identical spelling), Airtable's condition can silently detach from
      the old option. Re-open the condition and re-pick the option fresh
      from the dropdown.
   5. The script errors on a real record but not the test one — almost
      always a `getCellValue` (not `getCellValueAsString`) call on a
      linked/lookup field elsewhere in a customized version of the script
      above.

### 4.5.7 Work trial booking window (`/settings` → "Work trial booking window")

Candidates self-book their work trial date via `/work-trial-request`
(token-protected, exempted in `src/middleware.ts` the same way as the other
public forms above). By default they can pick any date up to
`DEFAULT_BOOKING_WINDOW_DAYS` (14) days out — see `src/lib/work-trial-timing.ts`.

A Recruitment Manager can pull that ceiling in — e.g. to stop bookings ahead
of a hiring freeze or a known cutoff date — from a new card on `/settings`.
This is backed by a new **App Settings** Airtable table: a singleton
(always-exactly-one-row) table holding app-wide config, created automatically
by `npm run airtable:schema` (§1.3) along with the other 12 tables. The
cutoff date is read/written via `GET`/`PATCH /api/settings`
(recruitment_manager-only, gated in `src/lib/permissions.ts` the same way as
the `/settings` page itself) and enforced **server-side** on both the read
side (`GET /api/public/work-trial-request` returns the effective `maxDate`
so the calendar greys out anything past it) and the write side (`POST
.../work-trial-request` rejects a `schedule` submission past that date with
`outside_booking_window`) — never only in the browser.

The cutoff is exclusive (no new date *on or after* it can be booked) and can
never push the window out further than the default 14 days, only pull it in.
Leaving it blank restores the default rolling window. No manual Airtable
automation setup is needed for this one — it's plain CRUD against the new
table, not an email-sending flow.

---

### 4.5.8 Requisition approval workflow (`/settings` → "Requisition approvals")

Every requisition — the in-app IPS Gap / SO forms, the quick-add dialog,
and the public `/requisition-request/*` links (§4.5.3) — is created as
`Pending Approval` and walks an ordered list of approvers before it becomes
an Open Role. The logic is all in `src/lib/requisitions/approval.ts`.

**Setting it up (Recruitment Manager, `/settings`):**

- **Approvers** — separate lists for **IPS** and **SO**, reordered by
  dragging the grip handle (or focusing it and using the arrow keys). Each
  IPS step is one of:
  - **Specific person** — a fixed Google account, e.g. the Deputy Head of
    IPS for final sign-off.
  - **Branch's Regional Manager** — resolved per request from the branch's
    `Regional Manager` name, via the **Regional managers** list below.
  - **Branch Manager** — the branch's `BM Email` (Settings → Branches).

  SO requests have no branch, so SO steps are always specific people. They
  can be limited to *New roles only* or *Replacements only* (e.g. HRBP and
  HR Ops only on new roles). Suggested IPS setup: Branch's Regional Manager
  → Deputy Head of IPS. Until a segment has approvers saved, its new
  requests wait for a Recruitment Manager to approve them in the app (and
  Google Chat says so).
- **Regional managers** — one row per RM name used on Branches (pre-filled
  from the branch data), each with the Google account they approve with.
  Matching is by name, case-insensitive. A short name like "Ndegwa" also
  matches "Ndegwa Gathuri", but only when exactly one entry fits. If an RM
  has no account on file, their step can't be emailed. Google Chat says
  what to fix, and **Resend email** on the request looks the RM up again.
- **Self-approval is skipped.** If the requester is a step's approver (e.g.
  an RM raising a gap for their own region), that step is dropped at
  submission and logged as *Skipped*. The request goes to the next approver.
- **Google Chat** — paste the space's incoming-webhook URL (Space → Apps &
  integrations → Webhooks) and use **Send test message** to check it.
  Every new request, each approval, a rejection and the new Open Role are
  posted there, threaded per requisition. These are sent by the app itself,
  not an Airtable automation. The thread is closed off when the Open Role
  is **Filled** (with who was hired) or **Cancelled**. That message says how
  long it took: days since the role opened, and since the request was
  submitted. If a filled role is reopened (e.g. a hire marked *Did not join*
  gives the seat back), that's posted too. Roles created directly in the
  Open Roles Register, not from a requisition, have no thread and post
  nothing.

Each request copies the workflow into its own `Approval Steps` field when
it's submitted, so editing the steps later only affects new requests.
Role-based steps (RM/BM) are looked up again when they become the current
step, so a changed or newly added RM account is used without resubmitting.

**How an approver acts:**

- **From the email** — the link opens `/requisition-approval?token=...`
  (no app login). They must **sign in with the Google account set for
  their step**; any other account is refused, so a forwarded email can't
  approve anything. The link is tied to that one step and stops working
  once the step is decided. Rejecting requires a comment.
- **In the app** — on `/requisitions`, the named approver (signed in as
  that Google account) sees **Review** on the row. A Recruitment Manager
  can also act on any step as a logged **override** (e.g. approver on
  leave). Everyone else sees **History**. Recruitment Users/Managers can
  **Resend email** to the current approver.

Every decision is appended to `Approval Log` (JSON: who, when, comment,
and whether it came from the email link, the app, or an override). On the
last approval the app creates the Open Role itself; status becomes
`Converted to Open Role`.

**New Airtable columns** (already added by `npm run airtable:schema`):

| Table | New columns |
|---|---|
| Requisitions | `Approval Steps`, `Approval Log`, `Current Approver Name`, `Current Approver Email`, `Approval Link`, `Approval Requested At`, `Approval Email Sent`, `Submitter Google Verified` |
| App Settings | `Requisition Workflows`, `Requisitions Chat Webhook URL` |

**Airtable automations to configure** (Automations → Create automation, in
the base):

A. **Approval email to the current approver** — this is what emails each
   approver in turn.
   - Trigger: *When a record matches conditions*, table `Requisitions`, all of:
     `Status` is `Pending Approval`; `Current Approver Email` is not empty;
     `Approval Link` is not empty; `Approval Email Sent` is unchecked.
   - Action 1: **Send email** — To: `Current Approver Email`. Subject:
     `Approval needed: {Req ID} – {Role Title} ({Segment})`. Body: who it's
     for (`Current Approver Name`), what's requested (`Role Title`,
     `Type`, `Headcount`, `Urgency`, `Submitter Name`), and the
     **`Approval Link`** as a button/link, plus a line saying they'll be
     asked to sign in with their Penda Google account.
   - Action 2: **Update record** (the trigger record) — check
     `Approval Email Sent`.

   Why this fires once per step: whenever the request moves to a new
   approver (or someone clicks Resend email), the app writes the new
   approver, a new link and a fresh `Approval Requested At`, and **clears
   `Approval Email Sent` in the same write**. That turns the record from
   not-matching into matching, which is the only change a "matches
   conditions" trigger fires on (same reasoning as the referee automations
   in §4.5.2 step 6). Action 2 then makes it stop matching until the next
   step. If you test with the automation switched off, the record is left
   matching, and Resend email won't re-fire it. Fix that by checking
   `Approval Email Sent` by hand once, then clicking Resend email.

B. **Approved — tell the requester.** Trigger: *When a record matches
   conditions*, table `Requisitions`, `Status` is `Converted to Open Role`.
   Send email to `Submitter Email` (merge `Submitter Name`, `Req ID`,
   `Role Title`): approved and now an open role in the pipeline.

C. **Rejected — tell the requester.** Trigger: *When a record matches
   conditions*, table `Requisitions`, `Status` is `Rejected`. Send email
   to `Submitter Email`. The rejection reason is in Google Chat and on the
   request's History in the app (`Approval Log` is JSON, so it isn't
   pasted into the email).

**Known limitations**

- An approver who can't sign in with Google can't approve from the email.
  A Recruitment Manager can approve on their behalf in the app; it's
  logged as an override.
- Requisitions created before this workflow existed keep their old
  label-only approver chain and show "All approved" or the old labels in
  the Approval column.

### 4.5.9 Joining tracker (signed vs. actually joined)

Moving a candidate to **Hired** (Candidates → Move Stage) now requires an
**expected joining date**, and starts their joining status at *Pending*.
From then on:

- The Candidates list shows each hire's joining status under their stage:
  *Joins 20 Oct*, *Due 20 Oct — confirm* (date passed, not yet
  confirmed), *Joined 21 Oct*, or *Did not join*.
- **Update Joining** (row menu, Hired candidates) marks them *Joined*
  (with the date they started) or *Did not join* (reason required). The
  first time someone is marked *Did not join*, you can give the seat back
  to their role: headcount filled −1, and a Filled role goes back to Open,
  which also posts "reopened" to the requisition's Google Chat thread.
- The **Joining tracker** strip above the list counts hires by state, each
  a filter chip, plus the drop-off rate (did not join ÷ hires with a
  known outcome). The dashboard's *Post-Offer Drop Rate* uses the same
  numbers. It previously read the barely-used Offers table, so it sat
  at 0%.

New columns on **Candidates** (added by `npm run airtable:schema`):
`Expected Joining Date`, `Joined On`, `Drop-off Reason`. The existing
`Joined` field (Pending / Joined / Did Not Join) holds the status. Hires
from before this change have no joining date. They show *No joining date*
until someone fills it in via Update Joining.

## 4.5.3 Public requisition-request links + 6-month employment confirmation

Two more no-login flows, same pattern as section 4.5 (no Supabase session,
no `/api/forms/issue-link` token needed for the requisition links since
they're static reusable URLs, not record-bound):

- `/requisition-request/so` and `/requisition-request/ips` — copy/paste or
  embed these anywhere (Slack, email signature, an intranet page). Anyone
  who opens one **signs in with their Penda Google account** (Google
  Identity Services, verified server-side — a non-Penda account is
  rejected), fills in their name, their own role, and the requisition
  details — no app login. The verified Google email becomes the request's
  `Submitter Email` (and `Submitter Google Verified` is checked). Get the
  links from the **Copy public link** button on `/requisitions` (visible to
  Recruitment User/Manager only).

  Submitting goes through the **same approval workflow as an in-app
  request** (§4.5.8): the requisition is created as `Pending Approval`,
  the first approver is emailed, and it only becomes an Open Role once the
  last approver signs off. (Before §4.5.8 these links skipped approval and
  created the Open Role immediately — that's no longer the case.)

- `/confirm-employment?token=...` — record-bound like the section 4.5 forms.
  Sent to the original requisition submitter roughly 6 months after their
  hire's start date, asking them to confirm the person is still employed.
  Mint a link via `/api/forms/issue-link` with
  `{ "type": "confirm-employment", "newEmployeeId": "recXXXX..." }`; the
  token is valid for 30 days (enough slack for an automation/email to land
  near the 6-month mark). Updates `NewEmployees.Confirmation 6mo` /
  `Confirmation 6mo At`, which feeds the dashboard's "6-Month Confirm Rate"
  KPI. Single-use — a second submission is rejected.

### New Airtable columns

Already defined in `scripts/lib/airtable-schema.js` — just re-run
`npm run airtable:schema` to create them (safe to re-run, only adds what's
missing):

| Table | New columns |
|---|---|
| Requisitions | `Submitter Name`, `Submitter Email`, `Submitter Role`, `Source` (`internal` / `public-link`), `Budget Evaluation Confirmed` (checkbox, SO only) |
| Open Roles | `Requisition Submitter Name`, `Requisition Submitter Email` |
| New Employees | `Confirmation 6mo` (`Pending` / `Confirmed` / `Not Confirmed`), `Confirmation 6mo At`, `Requisition Submitter Name`, `Requisition Submitter Email` |

No new env vars — `PUBLIC_FORM_JWT_SECRET`, `FORMS_ISSUE_SECRET`, and
`NEXT_PUBLIC_APP_URL` (section 4.5.1) are reused as-is.

### Airtable automations to configure

All five are plain "watch a field, send an email" automations — no app code
involved, same **Run a script → Send email** shape as section 4.5.2. Build
each as: **Automations → Create automation** in the Airtable base.

1. **Request approved / rejected** — now part of §4.5.8 (automations B
   and C there), for every source, not just public links. If you'd built
   the old "Request received & approved" automation (trigger
   `Source = public-link`), turn it off — public-link requests are no
   longer approved on creation.

2. **Allocated to a recruiter** — trigger: *When a record matches
   conditions*, table `Open Roles`, condition `Recruiter is not empty` (only
   fires once, when it goes from blank to set — add a second condition
   tracking "previous value was empty" if your Airtable plan supports it,
   otherwise accept it may refire on later recruiter changes). Send to
   `Requisition Submitter Email`, merge `Requisition Submitter Name`,
   `Recruiter`, `Title`.

3. **Offer extended** — trigger: *When a record is created*, table `Offers`.
   You'll need a lookup field on Offers (via Candidate → Open Role) to reach
   `Requisition Submitter Email` if one doesn't already exist — add it as a
   lookup/rollup field in Airtable's UI before wiring this automation. Send
   to that looked-up email, merge `Requisition Submitter Name`, role title,
   offer details.

4. **Joining confirmed** — trigger: *When a record matches conditions*,
   table `Offers`, condition `Joined = Joined` (or `Start Date is not
   empty`, whichever your process sets first). Same merge-chain lookup as
   #3.

5. **6-month confirmation request** — trigger: *At a scheduled time*
   (daily), table `New Employees`, condition `Start Date` is ~180 days ago
   **and** `Confirmation 6mo` is empty. Action: **Run a script** calling
   `/api/forms/issue-link` with
   `{ "type": "confirm-employment", "newEmployeeId": input.config().recordId }`
   (same auth pattern as section 4.5.2's script), then **Send email** to
   `Requisition Submitter Email` with the returned link.

### Known limitations

- No CAPTCHA on the requisition-request links — a hidden honeypot field is
  the only spam deterrent, acceptable since these are meant for
  internal-only distribution, not a public-indexed page.
- If a requisition's headcount is greater than 1 (multiple simultaneous
  hires for one role), status-update emails (#2–#4 above) follow whichever
  one candidate gets linked first — there's no per-candidate fan-out yet.
- Automation timing/reliability (scheduled triggers, email delivery) is
  entirely Airtable's responsibility — outside this app's control or
  monitoring.

---

## 5. Make.com

Deferred for now. Once the Airtable base and Supabase auth are confirmed
working end-to-end, come back here for the 16 scenario blueprints and import
instructions (`scripts/make-blueprints/`).

---

## 6. Africa's Talking (SMS)

Deferred along with Make.com, since the only consumer of Africa's Talking in
this system is the SMS-sending automations. When you're ready:

1. Register at [africastalking.com](https://africastalking.com).
2. Create an app in the dashboard to get a **username** and **API key**.
3. For production SMS (not the free sandbox), apply for a sender ID/shortcode
   under **SMS → Settings** — this requires business verification and can
   take a few days, so start it early if you know you'll need it.
4. Put the username and API key into `AFRICAS_TALKING_USERNAME` and
   `AFRICAS_TALKING_API_KEY` in `.env.local` when you get there.

---

## 7. AI assistant ("Penny")

Penny (the floating chat button on the dashboard) calls one of three free-tier
LLM providers, switchable per-conversation. Each is independent — set up as
many as you want; a provider with no key just won't work if selected.

**Data-safety design**: Penny's context is built from aggregate metrics and
an open-roles roster (`src/lib/ai/build-context.ts`) — candidate emails and
salaries (unless the signed-in user can already see salary) are never sent
to any provider, regardless of which one is selected. Candidate names are
included (candidates, interviews, work trials, offers), and — see §4.5.6 —
so is the reference-check AI insights layer, which by deliberate product
decision also includes candidate and referee names so its summaries read as
specific and useful rather than generic; that's a scoped exception, not a
blanket relaxation of this policy.

1. **Groq** (hosts GPT-OSS 120B) — sign up at
   [console.groq.com/keys](https://console.groq.com/keys), create a key, put
   it in `GROQ_API_KEY`. (Groq deprecated the previous default, Llama 3.3
   70B, on its free/developer tier on 2026-06-17 — GPT-OSS 120B is their
   recommended replacement, same free tier, same key.)
2. **Gemini** — get a free key at
   [aistudio.google.com/apikey](https://aistudio.google.com/apikey), put it
   in `GOOGLE_GENERATIVE_AI_API_KEY`. Note: Google's free/AI-Studio tier ToS
   allows prompt data to be used for product improvement (the paid/Vertex
   tier does not) — acceptable here only because of the aggregate-only
   context rule above.
3. **Cloudflare Workers AI** — in the Cloudflare dashboard, your account ID is
   in the URL (`dash.cloudflare.com/<account-id>/...`); put it in
   `CLOUDFLARE_ACCOUNT_ID`. Create an API token under **My Profile → API
   Tokens** scoped to Workers AI, put it in `CLOUDFLARE_API_TOKEN`.

**Actions**: Penny can propose changing an open role's status (e.g. "mark
IPS-014 as filled"). It always renders a Confirm/Cancel card first — nothing
is applied until you confirm — and reuses the same `canEdit` permission check
and Airtable-backed mutator the rest of the app uses, so Branch
Manager/Contributor accounts see a "no permission" message instead of the
change silently failing.

---

## Quick reference: what's done vs. pending

| Piece | Status |
|---|---|
| Airtable schema + seed scripts | ✅ `npm run airtable:schema` / `npm run airtable:seed` |
| Supabase project + Google OAuth wiring | ✅ this guide |
| `@penda.co.ke` domain restriction (server-side) | ✅ this guide |
| User roles, `/profile`, `/settings` (Users & roles) | ✅ section 4.6 |
| Public JWT form routes (`/work-trial`, `/bm-feedback`, `/referee`) | ✅ this guide |
| IPS Gap / SO Requisition guided forms (login required) | ✅ `/requisitions/new/ips`, `/requisitions/new/so` |
| Public requisition-request links + 6-month confirmation | ✅ section 4.5.3 (app side) / ⏳ you configure the 5 Airtable automations |
| Requisition approval workflow (Settings approvers, email links with Google sign-in, Google Chat) | ✅ section 4.5.8 (app side) / ⏳ you set approvers + webhook in Settings and configure Airtable automations A–C |
| Make.com scenario blueprints | ⏳ next phase |
| Africa's Talking SMS | ⏳ next phase |
| AI assistant ("Penny") — Groq/Gemini/Cloudflare, agentic actions | ✅ section 7 (app side) / ⏳ you add the API keys |
| Expansion Tracker (Kinoo, G44) | ✅ section 4.9 — done; both branches are live and flagged, and "+ New Branch" on `/expansion` handles any future one |
| Work trial booking window (`/settings`) | ✅ section 4.5.7 |
