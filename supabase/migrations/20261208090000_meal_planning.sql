create table public.meal_plan_entries (
	id uuid primary key default gen_random_uuid(),
	household_id uuid not null references public.households(id) on delete cascade,
	recipe_id uuid not null references public.recipes(id) on delete cascade,
	planned_date date not null,
	meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner')),
	multiplier numeric(4, 2) not null default 1 check (multiplier between 0.25 and 10),
	prep_tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(prep_tasks) = 'array'),
	created_by uuid not null default auth.uid() references auth.users(id),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (household_id, planned_date, meal_type)
);

create index meal_plan_entries_household_date_idx
on public.meal_plan_entries(household_id, planned_date);

alter table public.meal_plan_entries enable row level security;
revoke all on public.meal_plan_entries from anon, authenticated;
grant select, insert, update, delete on public.meal_plan_entries to authenticated;

create policy "Household members can read meal plans"
on public.meal_plan_entries for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can add meal plans"
on public.meal_plan_entries for insert to authenticated
with check (
	public.is_household_member(household_id)
	and created_by = (select auth.uid())
	and exists (
		select 1 from public.recipes
		where id = recipe_id and household_id = meal_plan_entries.household_id
	)
);

create policy "Household members can update meal plans"
on public.meal_plan_entries for update to authenticated
using (public.is_household_member(household_id))
with check (
	public.is_household_member(household_id)
	and exists (
		select 1 from public.recipes
		where id = recipe_id and household_id = meal_plan_entries.household_id
	)
);

create policy "Household members can delete meal plans"
on public.meal_plan_entries for delete to authenticated
using (public.is_household_member(household_id));
