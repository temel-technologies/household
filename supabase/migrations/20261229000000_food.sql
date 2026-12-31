-- Food module: the foods a household buys, what's in the pantry, recipes, the week's dinners and
-- the grocery list. The app works out portions and packs; these functions apply the result in one
-- step so two phones can't half-apply (or double-apply) a change.

-- Every food the household uses, with how it's sold and how long it keeps.
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- amounts everywhere are in this unit
  unit text not null check (unit in ('g', 'ml', 'each')),
  -- one can / bag / bottle, in `unit`
  pack_size numeric not null check (pack_size > 0),
  pack_label text not null default 'pack' check (char_length(pack_label) between 1 and 30),
  aisle text not null default 'Other' check (char_length(aisle) between 1 and 40),
  storage text not null default 'cupboard' check (storage in ('fridge', 'freezer', 'cupboard')),
  -- days it keeps unopened (null = no real limit) and once opened
  sealed_days int check (sealed_days between 1 and 3650),
  open_days int not null default 4 check (open_days between 1 and 3650),
  -- salt, oil, spices: assumed to be in the house unless marked as run out
  staple boolean not null default false,
  staple_out boolean not null default false,
  price_cents int check (price_cents >= 0),
  -- for turning cups and pieces into grams
  g_per_ml numeric check (g_per_ml > 0),
  each_amount numeric check (each_amount > 0),
  created_at timestamptz not null default now()
);
create unique index foods_household_name_idx on public.foods (household_id, lower(name));

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  image_url text,
  source_url text,
  source_name text,
  -- 'spoonacular:123' rows only hold the id, title and picture (their terms); the rest is looked up live.
  -- 'starter:tacos' rows are copies of the built-in dinners.
  external_id text,
  servings int check (servings between 1 and 50),
  minutes int check (minutes between 1 and 2880),
  calories int check (calories between 0 and 10000),
  -- [{ "food_id": uuid, "amount": number, "text": "1 can black beans" }]
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array'),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  created_at timestamptz not null default now(),
  unique (household_id, external_id),
  check (external_id is null or external_id not like 'spoonacular:%'
    or (ingredients = '[]' and steps = '[]' and calories is null and minutes is null and servings is null))
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  meal_date date not null,
  eaters int not null default 2 check (eaters between 1 and 50),
  status text not null default 'planned' check (status in ('planned', 'cooked', 'skipped')),
  cooked_at timestamptz,
  -- what cooking changed in the pantry, so it can be undone
  usage jsonb,
  created_at timestamptz not null default now()
);
create index meals_household_date_idx on public.meals (household_id, meal_date);

create table public.pantry_lots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid references public.foods (id) on delete cascade,
  -- cooked leftovers have a label and portions instead of a food
  label text check (label is null or char_length(label) between 1 and 200),
  meal_id uuid references public.meals (id) on delete set null,
  amount numeric not null check (amount >= 0),
  -- how much came in, to tell whether any has been used since
  start_amount numeric,
  bought_on date not null default current_date,
  opened_on date,
  use_by date,
  -- everything one photo added, so it can be undone together
  batch_id uuid,
  created_at timestamptz not null default now(),
  check ((food_id is null) <> (label is null))
);
create index pantry_lots_household_idx on public.pantry_lots (household_id) where amount > 0;
create index pantry_lots_batch_idx on public.pantry_lots (batch_id) where batch_id is not null;

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  food_id uuid references public.foods (id) on delete cascade,
  label text check (label is null or char_length(label) between 1 and 120),
  packs int not null default 1 check (packs between 1 and 999),
  -- "for tacos, 150 g spare"
  note text check (note is null or char_length(note) <= 300),
  -- 'plan' rows are rebuilt from the week's dinners; 'added' rows were typed or snapped in
  source text not null default 'plan' check (source in ('plan', 'added')),
  bought_at timestamptz,
  lot_id uuid references public.pantry_lots (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((food_id is null) <> (label is null))
);
create index shopping_items_household_idx on public.shopping_items (household_id);

create table public.food_settings (
  household_id uuid primary key references public.households (id) on delete cascade,
  weekly_budget_cents int not null default 5000 check (weekly_budget_cents between 0 and 1000000)
);

-- A row can only point at foods, recipes, meals and lots from its own household.
create or replace function public.food_same_household()
returns trigger language plpgsql set search_path = public as $$
declare r jsonb := to_jsonb(new);
begin
  if r->>'food_id' is not null and not exists
    (select 1 from foods where id = (r->>'food_id')::uuid and household_id = new.household_id) then
    raise exception 'That food belongs to another household';
  end if;
  if r->>'recipe_id' is not null and not exists
    (select 1 from recipes where id = (r->>'recipe_id')::uuid and household_id = new.household_id) then
    raise exception 'That recipe belongs to another household';
  end if;
  if r->>'meal_id' is not null and not exists
    (select 1 from meals where id = (r->>'meal_id')::uuid and household_id = new.household_id) then
    raise exception 'That dinner belongs to another household';
  end if;
  if r->>'lot_id' is not null and not exists
    (select 1 from pantry_lots where id = (r->>'lot_id')::uuid and household_id = new.household_id) then
    raise exception 'That pantry item belongs to another household';
  end if;
  return new;
end $$;

create trigger meals_same_household before insert or update on public.meals
  for each row execute function public.food_same_household();
create trigger pantry_lots_same_household before insert or update on public.pantry_lots
  for each row execute function public.food_same_household();
create trigger shopping_items_same_household before insert or update on public.shopping_items
  for each row execute function public.food_same_household();

do $$
declare t text;
begin
  foreach t in array array['foods', 'recipes', 'meals', 'pantry_lots', 'shopping_items', 'food_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "members manage %s" on public.%I for all using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))',
      t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Functions. All run as the caller, so the policies above still apply.
-- ---------------------------------------------------------------------------

-- Save the week's dinners (when p_meals isn't null) and replace what's still to buy.
-- Cooked dinners, bought items and things added by hand are left alone.
create or replace function public.food_save_plan(p_household uuid, p_from date, p_to date, p_meals jsonb, p_items jsonb)
returns void language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('food:' || p_household::text));
  if p_meals is not null then
    delete from meals where household_id = p_household and status = 'planned' and meal_date between p_from and p_to;
    insert into meals (household_id, recipe_id, meal_date, eaters)
      select p_household, (m->>'recipe_id')::uuid, (m->>'meal_date')::date, (m->>'eaters')::int
      from jsonb_array_elements(p_meals) m;
  end if;
  delete from shopping_items where household_id = p_household and source = 'plan' and bought_at is null;
  insert into shopping_items (household_id, food_id, packs, note, source)
    select p_household, (i->>'food_id')::uuid, (i->>'packs')::int, i->>'note', 'plan'
    from jsonb_array_elements(p_items) i;
end $$;

-- Tick something on the list: it goes in the pantry. Ticking twice (two phones) adds it once.
create or replace function public.food_buy_item(p_item uuid, p_amount numeric, p_bought_on date, p_use_by date)
returns void language plpgsql set search_path = public as $$
declare it shopping_items; new_lot uuid;
begin
  select * into it from shopping_items where id = p_item for update;
  if not found or it.bought_at is not null then return; end if;
  if it.food_id is not null and p_amount > 0 then
    insert into pantry_lots (household_id, food_id, amount, start_amount, bought_on, use_by)
      values (it.household_id, it.food_id, p_amount, p_amount, p_bought_on, p_use_by) returning id into new_lot;
  end if;
  if it.food_id is not null then
    update foods set staple_out = false where id = it.food_id and staple_out;
  end if;
  update shopping_items set bought_at = now(), lot_id = new_lot where id = p_item;
end $$;

create or replace function public.food_unbuy_item(p_item uuid)
returns void language plpgsql set search_path = public as $$
declare it shopping_items;
begin
  select * into it from shopping_items where id = p_item for update;
  if not found or it.bought_at is null then return; end if;
  if exists (select 1 from pantry_lots where id = it.lot_id and (amount <> start_amount or opened_on is not null)) then
    raise exception 'Some of this has already been used, so it can''t be unticked. Change the amount in the pantry instead.';
  end if;
  delete from pantry_lots where id = it.lot_id;
  update foods set staple_out = true where id = it.food_id and staple;
  update shopping_items set bought_at = null, lot_id = null where id = p_item;
end $$;

-- Mark a dinner cooked.
--   p_take: [{ "lot_id", "amount" }]                       what came out of each pantry item
--   p_add:  [{ "food_id"|"label", "amount", "opened_on", "bought_on", "use_by" }]  what's left opened, plus leftovers
create or replace function public.food_cook_meal(p_meal uuid, p_take jsonb, p_add jsonb)
returns void language plpgsql set search_path = public as $$
declare ml meals; x jsonb; new_id uuid; added jsonb := '[]';
begin
  select * into ml from meals where id = p_meal for update;
  if not found then raise exception 'That dinner is gone'; end if;
  if ml.status = 'cooked' then return; end if;
  for x in select * from jsonb_array_elements(p_take) loop
    update pantry_lots set amount = amount - (x->>'amount')::numeric
      where id = (x->>'lot_id')::uuid and household_id = ml.household_id and amount >= (x->>'amount')::numeric;
    if not found then raise exception 'The pantry just changed. Try again.'; end if;
  end loop;
  for x in select * from jsonb_array_elements(p_add) loop
    insert into pantry_lots (household_id, food_id, label, meal_id, amount, bought_on, opened_on, use_by)
      values (ml.household_id, (x->>'food_id')::uuid, x->>'label', p_meal, (x->>'amount')::numeric,
              coalesce((x->>'bought_on')::date, current_date), (x->>'opened_on')::date, (x->>'use_by')::date)
      returning id into new_id;
    added := added || jsonb_build_object('lot_id', new_id, 'amount', (x->>'amount')::numeric);
  end loop;
  update meals set status = 'cooked', cooked_at = now(), usage = jsonb_build_object('take', p_take, 'added', added)
    where id = p_meal;
end $$;

-- Put everything back. Refused once something it left behind has been used, because the numbers would be wrong.
create or replace function public.food_uncook_meal(p_meal uuid)
returns void language plpgsql set search_path = public as $$
declare ml meals; x jsonb;
begin
  select * into ml from meals where id = p_meal for update;
  if not found or ml.status <> 'cooked' then return; end if;
  for x in select * from jsonb_array_elements(coalesce(ml.usage->'added', '[]')) loop
    delete from pantry_lots where id = (x->>'lot_id')::uuid and amount = (x->>'amount')::numeric;
    if not found then raise exception 'Some of what this dinner left over has already been used, so it can''t be undone.'; end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(ml.usage->'take', '[]')) loop
    update pantry_lots set amount = amount + (x->>'amount')::numeric where id = (x->>'lot_id')::uuid;
  end loop;
  update meals set status = 'planned', cooked_at = null, usage = null where id = p_meal;
end $$;

-- Put a photo's worth of groceries away. An item that was on the list is ticked off with it.
--   p_items: [{ "food_id", "amount", "bought_on", "use_by", "item_id"?, "price_cents"? }]
create or replace function public.food_add_batch(p_household uuid, p_batch uuid, p_items jsonb)
returns void language plpgsql set search_path = public as $$
declare x jsonb; new_lot uuid;
begin
  perform pg_advisory_xact_lock(hashtext('food:' || p_household::text));
  if exists (select 1 from pantry_lots where batch_id = p_batch and household_id = p_household) then return; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    insert into pantry_lots (household_id, food_id, amount, start_amount, bought_on, use_by, batch_id)
      values (p_household, (x->>'food_id')::uuid, (x->>'amount')::numeric, (x->>'amount')::numeric, (x->>'bought_on')::date, (x->>'use_by')::date, p_batch)
      returning id into new_lot;
    if x->>'item_id' is not null then
      update shopping_items set bought_at = now(), lot_id = new_lot
        where id = (x->>'item_id')::uuid and household_id = p_household and bought_at is null;
    end if;
    if x->>'price_cents' is not null then
      update foods set price_cents = (x->>'price_cents')::int where id = (x->>'food_id')::uuid and household_id = p_household;
    end if;
  end loop;
end $$;

create or replace function public.food_undo_batch(p_household uuid, p_batch uuid)
returns void language plpgsql set search_path = public as $$
begin
  if exists (select 1 from pantry_lots where batch_id = p_batch and household_id = p_household
             and (amount <> start_amount or opened_on is not null)) then
    raise exception 'Some of these have already been used, so they can''t be undone together. Change them in the pantry instead.';
  end if;
  update shopping_items set bought_at = null, lot_id = null
    where household_id = p_household
      and lot_id in (select id from pantry_lots where batch_id = p_batch and household_id = p_household);
  delete from pantry_lots where batch_id = p_batch and household_id = p_household;
end $$;

-- Open one pack: it comes off the sealed stock and gets its own use-by date.
create or replace function public.food_open_pack(p_lot uuid, p_amount numeric, p_opened_on date, p_use_by date)
returns void language plpgsql set search_path = public as $$
declare l pantry_lots;
begin
  select * into l from pantry_lots where id = p_lot for update;
  if not found or l.opened_on is not null or l.amount <= 0 then return; end if;
  if l.amount <= p_amount then
    update pantry_lots set opened_on = p_opened_on, use_by = p_use_by where id = p_lot;
  else
    update pantry_lots set amount = amount - p_amount where id = p_lot;
    insert into pantry_lots (household_id, food_id, amount, bought_on, opened_on, use_by)
      values (l.household_id, l.food_id, p_amount, l.bought_on, p_opened_on, p_use_by);
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'food_save_plan(uuid, date, date, jsonb, jsonb)', 'food_buy_item(uuid, numeric, date, date)', 'food_unbuy_item(uuid)',
    'food_cook_meal(uuid, jsonb, jsonb)', 'food_uncook_meal(uuid)', 'food_add_batch(uuid, uuid, jsonb)',
    'food_undo_batch(uuid, uuid)', 'food_open_pack(uuid, numeric, date, date)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

alter publication supabase_realtime add table public.foods, public.recipes, public.meals, public.pantry_lots, public.shopping_items;
