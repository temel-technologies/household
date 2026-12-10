-- Household tasks module: households, members, recurring tasks and their occurrences.
-- An occurrence is one "instance" of a task with a window (e.g. Sat–Sun) during which it can be done.
-- Completed occurrences double as the activity log (who, when, effort).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Households & members
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique default upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 6)),
  auto_close_overdue boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color text not null default '#3A6EA5',
  reminders_enabled boolean not null default true,
  plan_reminder_time text not null default '20:00' check (plan_reminder_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- MVP: one household per person
  unique (user_id)
);

-- Security-definer helper so RLS policies can check membership without recursion.
create or replace function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Tasks (the recurring definition)
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  notes text,
  effort smallint not null default 2 check (effort between 1 and 5),
  -- how often a new occurrence appears
  frequency text not null check (frequency in ('once', 'daily', 'weekly', 'fortnightly', 'monthly', 'every_n_days')),
  interval_days int check (interval_days between 2 and 365),
  -- how long each occurrence stays open: a specific day, the weekend, the whole week/month, or a span
  window_kind text not null check (window_kind in ('day', 'weekend', 'week', 'month', 'span')),
  weekday smallint check (weekday between 0 and 6), -- 0 = Sunday, used by weekly/fortnightly 'day'
  start_date date not null default current_date,
  due_date date, -- end of the window for one-off tasks
  default_assignee uuid references auth.users (id) on delete set null,
  remind_days_before int not null default 0 check (remind_days_before between 0 and 30),
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint every_n_days_has_interval check (frequency <> 'every_n_days' or interval_days is not null),
  constraint once_due_after_start check (due_date is null or due_date >= start_date)
);

create index tasks_household_idx on public.tasks (household_id) where active;

-- ---------------------------------------------------------------------------
-- Occurrences (what shows up on the to-do list; completed ones are the log)
-- ---------------------------------------------------------------------------
create table public.task_occurrences (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  window_start date not null,
  window_end date not null,
  status text not null default 'open' check (status in ('open', 'done', 'skipped', 'missed')),
  planned_for date,
  planned_by uuid references auth.users (id) on delete set null,
  completed_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  closed_at timestamptz,
  effort smallint not null check (effort between 1 and 5),
  created_at timestamptz not null default now(),
  unique (task_id, window_start),
  check (window_end >= window_start)
);

create index task_occurrences_open_idx on public.task_occurrences (household_id, window_end) where status = 'open';
create index task_occurrences_completed_idx on public.task_occurrences (household_id, completed_at desc) where status = 'done';

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.tasks enable row level security;
alter table public.task_occurrences enable row level security;

create policy "members read household" on public.households
  for select using (public.is_household_member(id));
create policy "members update household" on public.households
  for update using (public.is_household_member(id)) with check (public.is_household_member(id));

create policy "members read members" on public.household_members
  for select using (public.is_household_member(household_id));
create policy "update own membership" on public.household_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "leave household" on public.household_members
  for delete using (user_id = auth.uid());

create policy "members manage tasks" on public.tasks
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "members manage occurrences" on public.task_occurrences
  for all using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.tasks t where t.id = task_id and t.household_id = task_occurrences.household_id)
  );

-- ---------------------------------------------------------------------------
-- Create / join a household (needs to run before the caller is a member)
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into households (name) values (trim(p_name)) returning id into hid;
  insert into household_members (household_id, user_id, display_name, color)
  values (hid, auth.uid(), trim(p_display_name), '#3A6EA5');
  return hid;
end;
$$;

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
  member_count int;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select id into hid from households where invite_code = upper(trim(p_code));
  if hid is null then
    raise exception 'No household found for that invite code';
  end if;
  select count(*) into member_count from household_members where household_id = hid;
  insert into household_members (household_id, user_id, display_name, color)
  values (
    hid,
    auth.uid(),
    trim(p_display_name),
    (array['#B3546B', '#3E8E6A', '#8A5CB8', '#C9762B'])[(member_count % 4) + 1]
  );
  return hid;
end;
$$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;

-- Live updates so partners see each other's swipes.
alter publication supabase_realtime add table public.task_occurrences;
alter publication supabase_realtime add table public.tasks;
