-- Parking receipts to claim back: a photo, what was read from it, and whether it's been submitted.
-- Private to the person who added them, like finance accounts.
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the day parked; null until it's read or typed in
  receipt_date date,
  -- the possible days when the receipt could be read two ways (03/04), for the person to pick from
  date_options date[] not null default '{}' check (cardinality(date_options) <= 4),
  amount_cents int check (amount_cents between 0 and 10000000),
  file_name text not null check (char_length(file_name) between 1 and 200),
  -- fingerprint of the original file, so adding the same zip twice doesn't double anything
  photo_hash text not null check (char_length(photo_hash) between 8 and 64),
  downloaded_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, photo_hash)
);
create index receipts_user_date_idx on public.receipts (user_id, receipt_date desc);
alter table public.receipts enable row level security;
create policy "own receipts" on public.receipts
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Photos live at <user id>/<receipt id>.jpg, with a small copy next to each for the list.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('receipts', 'receipts', false, 10485760, array['image/jpeg'])
  on conflict (id) do nothing;
create policy "read own receipt photos" on storage.objects
  for select to authenticated using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "add own receipt photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "remove own receipt photos" on storage.objects
  for delete to authenticated using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Reading costs a little per photo, so each person gets a daily limit. Only the function below changes the counts.
create table public.receipt_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  uses int not null default 0,
  primary key (user_id, day)
);
alter table public.receipt_usage enable row level security;

create or replace function public.receipt_count_use()
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from household_members where user_id = auth.uid()) then return false; end if;
  insert into receipt_usage (user_id, uses) values (auth.uid(), 1)
    on conflict (user_id, day) do update set uses = receipt_usage.uses + 1
    returning uses into n;
  return n <= 200;
end $$;
revoke all on function public.receipt_count_use() from public, anon;
grant execute on function public.receipt_count_use() to authenticated;
