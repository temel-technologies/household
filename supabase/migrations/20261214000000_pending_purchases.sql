-- Purchases logged the moment they happen (e.g. from an Apple Pay shortcut), before the card
-- statement arrives. They count against their envelope right away; when the statement is
-- imported each is matched to the real transaction (and hands it its envelope), so nothing
-- is counted twice.

create table public.finance_pending (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  envelope_id uuid references public.finance_envelopes (id) on delete set null,
  -- the card it was paid with, when known
  account_id uuid references public.finance_accounts (id) on delete set null,
  amount_cents bigint not null check (amount_cents > 0),
  merchant text check (merchant is null or char_length(merchant) <= 120),
  purchase_date date not null default current_date,
  logged_by uuid references auth.users (id) on delete set null default auth.uid(),
  -- set when the statement's real transaction is found
  matched_txn_id uuid references public.finance_transactions (id) on delete set null,
  -- the person said it won't show up (cancelled, returned, logged by mistake)
  dismissed boolean not null default false,
  created_at timestamptz not null default now()
);

create index finance_pending_open_idx on public.finance_pending (household_id, purchase_date) where matched_txn_id is null and not dismissed;

alter table public.finance_pending enable row level security;

create policy "members manage pending purchases" on public.finance_pending
  for all using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (envelope_id is null or exists (select 1 from public.finance_envelopes e where e.id = envelope_id and e.household_id = finance_pending.household_id))
  );

-- partners see each other's logs live
alter publication supabase_realtime add table public.finance_pending;
