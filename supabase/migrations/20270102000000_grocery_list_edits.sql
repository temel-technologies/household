-- The grocery list is rebuilt from the planned dinners, so a change made by hand is kept with the
-- food: how many packs more (or fewer) than the dinners ask for, until the last dinner it was for.
alter table public.foods
  add column list_adjust int not null default 0 check (list_adjust between -999 and 999),
  add column list_adjust_until date;
