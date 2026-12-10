-- Contribution room for investment accounts (TFSA, RRSP, FHSA…).
--
-- Per year: the limit the account's owner has for that year, and how much was already contributed
-- that year before it was tracked here. Contributions tracked in the app (transfers into the
-- account) are added on top.
-- Per account (lifetime): what was contributed before the first tracked year, and an optional
-- lifetime limit (e.g. FHSA's $40,000).

alter table public.finance_accounts
  add column contributions_before_cents bigint not null default 0 check (contributions_before_cents >= 0),
  add column lifetime_limit_cents bigint check (lifetime_limit_cents is null or lifetime_limit_cents >= 0);

create table public.finance_contribution_years (
  account_id uuid not null references public.finance_accounts (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  year int not null check (year between 1990 and 2100),
  -- room for the year; null = not entered
  limit_cents bigint check (limit_cents is null or limit_cents >= 0),
  -- contributed that year before it was tracked in the app
  prior_cents bigint not null default 0 check (prior_cents >= 0),
  primary key (account_id, year)
);

alter table public.finance_contribution_years enable row level security;

create policy "see contribution years" on public.finance_contribution_years
  for select using (public.can_see_finance_account(account_id));
create policy "manage contribution years" on public.finance_contribution_years
  for all using (public.can_edit_finance_account(account_id))
  with check (public.can_edit_finance_account(account_id) and public.is_household_member(household_id));
