-- Calendar events, assigned to one or more household members, with optional lead-up tasks.
-- Lead-up tasks are ordinary one-off tasks linked to the event and due a number of days before it.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  notes text,
  event_date date not null,
  event_time text check (event_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  -- who it's for: one member, several, or empty for "everyone"
  assignees uuid[] not null default '{}',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index events_household_date_idx on public.events (household_id, event_date);

alter table public.events enable row level security;

create policy "members manage events" on public.events
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Link tasks to an event. Deleting an event keeps the task history (link is cleared).
alter table public.tasks
  add column event_id uuid references public.events (id) on delete set null,
  add column event_offset_days int check (event_offset_days between 0 and 365);

create index tasks_event_idx on public.tasks (event_id) where event_id is not null;

alter publication supabase_realtime add table public.events;
