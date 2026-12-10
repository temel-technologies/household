-- Splitting one purchase across several envelopes ("$20 Gas, $25 Snack" or "60% Shared / 40% Personal").
-- A split belongs to either a pending purchase (logged at the till) or an imported transaction.
-- When a pending purchase is matched to its statement charge, its splits are copied to the charge.

create table public.finance_splits (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  pending_id uuid references public.finance_pending (id) on delete cascade,
  txn_id uuid references public.finance_transactions (id) on delete cascade,
  envelope_id uuid not null references public.finance_envelopes (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  check ((pending_id is null) <> (txn_id is null))
);

create index finance_splits_pending_idx on public.finance_splits (pending_id) where pending_id is not null;
create index finance_splits_txn_idx on public.finance_splits (txn_id) where txn_id is not null;

alter table public.finance_splits enable row level security;

create policy "members manage splits" on public.finance_splits
  for all using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.finance_envelopes e where e.id = envelope_id and e.household_id = finance_splits.household_id)
    and (txn_id is null or exists (select 1 from public.finance_transactions t where t.id = txn_id and public.can_see_finance_account(t.account_id)))
  );

alter publication supabase_realtime add table public.finance_splits;
