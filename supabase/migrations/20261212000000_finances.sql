-- Finances: accounts (shared or personal), imported statements, transactions, category rules.
-- Amounts are stored in cents, signed from the account holder's point of view:
-- negative = money out (spending, transfers out), positive = money in.

create table public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('chequing', 'savings', 'credit_card', 'other')),
  institution text,
  -- null = shared by the household; otherwise the person it belongs to
  owner_id uuid references auth.users (id) on delete set null,
  -- personal accounts: whether the rest of the household may see them
  visible_to_household boolean not null default false,
  currency text not null default 'CAD',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index finance_accounts_household_idx on public.finance_accounts (household_id);

create table public.finance_statements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  account_id uuid not null references public.finance_accounts (id) on delete cascade,
  filename text,
  period_start date not null,
  period_end date not null,
  row_count int not null default 0,
  imported_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  account_id uuid not null references public.finance_accounts (id) on delete cascade,
  statement_id uuid references public.finance_statements (id) on delete cascade,
  txn_date date not null,
  posted_date date,
  description text not null,
  amount_cents bigint not null,
  balance_cents bigint,
  currency text not null default 'CAD',
  raw_type text,
  kind text not null check (kind in ('spend', 'income', 'transfer', 'refund', 'fee')),
  category text not null default 'Other',
  -- the matching transaction on the other account when money moved between our own accounts
  transfer_pair_id uuid references public.finance_transactions (id) on delete set null,
  -- stable per-row key so re-uploading a statement doesn't duplicate rows
  dedupe_key text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (account_id, dedupe_key)
);

create index finance_transactions_household_date_idx on public.finance_transactions (household_id, txn_date desc);
create index finance_transactions_account_idx on public.finance_transactions (account_id, txn_date desc);

create table public.finance_category_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  pattern text not null check (char_length(pattern) between 2 and 80),
  category text not null,
  created_at timestamptz not null default now(),
  unique (household_id, pattern)
);

-- ---------------------------------------------------------------------------
-- Access: shared accounts are visible to and editable by every member.
-- Personal accounts are editable by their owner and visible to others only if shared out.
-- ---------------------------------------------------------------------------
create or replace function public.can_see_finance_account(aid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.finance_accounts a
    where a.id = aid
      and public.is_household_member(a.household_id)
      and (a.owner_id is null or a.owner_id = auth.uid() or a.visible_to_household)
  );
$$;

create or replace function public.can_edit_finance_account(aid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.finance_accounts a
    where a.id = aid
      and public.is_household_member(a.household_id)
      and (a.owner_id is null or a.owner_id = auth.uid())
  );
$$;

alter table public.finance_accounts enable row level security;
alter table public.finance_statements enable row level security;
alter table public.finance_transactions enable row level security;
alter table public.finance_category_rules enable row level security;

create policy "see accounts" on public.finance_accounts
  for select using (
    public.is_household_member(household_id)
    and (owner_id is null or owner_id = auth.uid() or visible_to_household)
  );
create policy "add accounts" on public.finance_accounts
  for insert with check (
    public.is_household_member(household_id) and (owner_id is null or owner_id = auth.uid())
  );
create policy "edit accounts" on public.finance_accounts
  for update using (public.is_household_member(household_id) and (owner_id is null or owner_id = auth.uid()))
  with check (public.is_household_member(household_id) and (owner_id is null or owner_id = auth.uid()));
create policy "delete accounts" on public.finance_accounts
  for delete using (public.is_household_member(household_id) and (owner_id is null or owner_id = auth.uid()));

create policy "see statements" on public.finance_statements
  for select using (public.can_see_finance_account(account_id));
create policy "manage statements" on public.finance_statements
  for all using (public.can_edit_finance_account(account_id))
  with check (public.can_edit_finance_account(account_id) and public.is_household_member(household_id));

create policy "see transactions" on public.finance_transactions
  for select using (public.can_see_finance_account(account_id));
create policy "manage transactions" on public.finance_transactions
  for all using (public.can_edit_finance_account(account_id))
  with check (public.can_edit_finance_account(account_id) and public.is_household_member(household_id));

-- Pairing a transfer touches the other side too, which may be a partner's account you can see
-- but not edit. This function only links the two rows (and marks them as transfers).
create or replace function public.pair_finance_transfer(a uuid, b uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ta public.finance_transactions;
  tb public.finance_transactions;
begin
  select * into ta from public.finance_transactions where id = a;
  select * into tb from public.finance_transactions where id = b;
  if ta.id is null or tb.id is null then raise exception 'transaction not found'; end if;
  if ta.household_id <> tb.household_id or ta.account_id = tb.account_id then raise exception 'not a transfer between two accounts'; end if;
  if not (public.can_see_finance_account(ta.account_id) and public.can_see_finance_account(tb.account_id)) then
    raise exception 'not allowed';
  end if;
  if ta.amount_cents <> -tb.amount_cents then raise exception 'amounts do not match'; end if;
  update public.finance_transactions set transfer_pair_id = b, kind = 'transfer', category = 'Transfer' where id = a;
  update public.finance_transactions set transfer_pair_id = a, kind = 'transfer', category = 'Transfer' where id = b;
end;
$$;

revoke all on function public.pair_finance_transfer(uuid, uuid) from public, anon;
grant execute on function public.pair_finance_transfer(uuid, uuid) to authenticated;

create policy "members manage category rules" on public.finance_category_rules
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
