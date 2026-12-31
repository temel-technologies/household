-- Photo reading and recipe search cost money or come from a small daily allowance, so each household
-- gets a daily limit. Nobody can read or change the counts directly; only the function below does.
create table public.food_usage (
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null default current_date,
  kind text not null check (kind in ('read', 'search')),
  uses int not null default 0,
  primary key (household_id, day, kind)
);
alter table public.food_usage enable row level security;

create or replace function public.food_count_use(p_kind text)
returns boolean language plpgsql security definer set search_path = public as $$
declare hid uuid; n int;
begin
  select household_id into hid from household_members where user_id = auth.uid();
  if hid is null then return false; end if;
  insert into food_usage (household_id, kind, uses) values (hid, p_kind, 1)
    on conflict (household_id, day, kind) do update set uses = food_usage.uses + 1
    returning uses into n;
  return n <= case p_kind when 'read' then 40 else 60 end;
end $$;
revoke all on function public.food_count_use(text) from public, anon;
grant execute on function public.food_count_use(text) to authenticated;
