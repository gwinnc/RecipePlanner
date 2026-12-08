create table public.grocery_list_checks (
	household_id uuid not null references public.households(id) on delete cascade,
	plan_start date not null,
	item_key text not null,
	created_at timestamptz not null default now(),
	primary key (household_id, plan_start, item_key)
);

create table public.household_grocery_staples (
	household_id uuid not null references public.households(id) on delete cascade,
	ingredient_key text not null,
	created_at timestamptz not null default now(),
	primary key (household_id, ingredient_key)
);

alter table public.grocery_list_checks enable row level security;
alter table public.household_grocery_staples enable row level security;
revoke all on public.grocery_list_checks, public.household_grocery_staples from anon, authenticated;
grant select, insert, update, delete on public.grocery_list_checks to authenticated;
grant select, insert, update, delete on public.household_grocery_staples to authenticated;

create policy "Household members can read grocery checks"
on public.grocery_list_checks for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can add grocery checks"
on public.grocery_list_checks for insert to authenticated
with check (public.is_household_member(household_id));

create policy "Household members can update grocery checks"
on public.grocery_list_checks for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Household members can remove grocery checks"
on public.grocery_list_checks for delete to authenticated
using (public.is_household_member(household_id));

create policy "Household members can read grocery staples"
on public.household_grocery_staples for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can add grocery staples"
on public.household_grocery_staples for insert to authenticated
with check (public.is_household_member(household_id));

create policy "Household members can update grocery staples"
on public.household_grocery_staples for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Household members can remove grocery staples"
on public.household_grocery_staples for delete to authenticated
using (public.is_household_member(household_id));
