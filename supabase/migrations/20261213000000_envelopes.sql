-- Envelopes: named pots of spending (Insurance, Gas, Parking, Groceries, Dates…) with an optional
-- monthly budget. Each envelope is backed by one or more accounts; one of them is the account the
-- envelope is paid from today (others are older/extra accounts, e.g. an old Dates account).
-- Spending is matched to an envelope by: the transaction's own override, then a merchant rule,
-- then a category rule, then (for spending made straight from an account) the account's only envelope.

alter table public.finance_accounts
  add column purpose text check (purpose is null or char_length(purpose) <= 200);

create table public.finance_envelopes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  purpose text check (purpose is null or char_length(purpose) <= 200),
  monthly_budget_cents bigint check (monthly_budget_cents is null or monthly_budget_cents >= 0),
  created_at timestamptz not null default now()
);

create index finance_envelopes_household_idx on public.finance_envelopes (household_id);

create table public.finance_envelope_accounts (
  envelope_id uuid not null references public.finance_envelopes (id) on delete cascade,
  account_id uuid not null references public.finance_accounts (id) on delete cascade,
  -- the account this envelope is paid from today
  is_primary boolean not null default false,
  primary key (envelope_id, account_id)
);

create unique index finance_envelope_accounts_one_primary on public.finance_envelope_accounts (envelope_id) where is_primary;

create table public.finance_fund_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- 'category' rules match the transaction's category; 'merchant' rules match a merchant name
  -- inside the description (case-insensitive)
  rule_type text not null check (rule_type in ('category', 'merchant')),
  pattern text not null check (char_length(pattern) between 1 and 80),
  envelope_id uuid not null references public.finance_envelopes (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (household_id, rule_type, pattern)
);

-- A single transaction put in a different envelope than its rules say.
alter table public.finance_transactions
  add column envelope_id uuid references public.finance_envelopes (id) on delete set null;

alter table public.finance_envelopes enable row level security;
alter table public.finance_envelope_accounts enable row level security;
alter table public.finance_fund_rules enable row level security;

create policy "members manage envelopes" on public.finance_envelopes
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Links are visible when you can see both the envelope's household and the account.
create policy "see envelope accounts" on public.finance_envelope_accounts
  for select using (
    exists (select 1 from public.finance_envelopes e where e.id = envelope_id and public.is_household_member(e.household_id))
    and public.can_see_finance_account(account_id)
  );
create policy "manage envelope accounts" on public.finance_envelope_accounts
  for all using (
    exists (select 1 from public.finance_envelopes e where e.id = envelope_id and public.is_household_member(e.household_id))
    and public.can_see_finance_account(account_id)
  )
  with check (
    exists (
      select 1 from public.finance_envelopes e
      join public.finance_accounts a on a.id = account_id and a.household_id = e.household_id
      where e.id = envelope_id and public.is_household_member(e.household_id)
    )
    and public.can_see_finance_account(account_id)
  );

create policy "members manage fund rules" on public.finance_fund_rules
  for all using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.finance_envelopes e where e.id = envelope_id and e.household_id = finance_fund_rules.household_id)
  );
