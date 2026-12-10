-- Expected income: paycheques, top-ups, stock vests… each with a schedule, so the app can show
-- what's coming and check it against the deposits on uploaded statements.
--
-- schedule:
--   biweekly     every 14 days from start_date
--   semimonthly  on each day in days_of_month (e.g. 5 and 23)
--   monthly      on days_of_month[1] (31 = the last day of shorter months)
--   quarterly    every 3 months on start_date's day
--   once         just start_date
-- Day-of-month dates that land on a weekend are expected the Friday before.

create table public.finance_income_sources (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- expected take-home per payment (an estimate for vests)
  amount_cents bigint not null check (amount_cents > 0),
  schedule text not null check (schedule in ('biweekly', 'semimonthly', 'monthly', 'quarterly', 'once')),
  start_date date not null,
  days_of_month int[] check (days_of_month is null or (cardinality(days_of_month) between 1 and 2 and 1 <= all (days_of_month) and 31 >= all (days_of_month))),
  end_date date,
  -- null = household income; otherwise whose it is
  owner_id uuid references auth.users (id) on delete set null,
  -- where it's deposited; when set, any money into this account can confirm it arrived
  account_id uuid references public.finance_accounts (id) on delete set null,
  created_at timestamptz not null default now()
);

create index finance_income_sources_household_idx on public.finance_income_sources (household_id);

alter table public.finance_income_sources enable row level security;

create policy "members manage income sources" on public.finance_income_sources
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
