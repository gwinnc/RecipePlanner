create table public.grocery_list_manual_items (
	id uuid primary key default gen_random_uuid(),
	household_id uuid not null references public.households(id) on delete cascade,
	plan_start date not null,
	name text not null check (char_length(btrim(name)) between 1 and 120),
	quantity text not null default '' check (char_length(quantity) <= 80),
	created_by uuid not null default auth.uid() references auth.users(id),
	created_at timestamptz not null default now()
);

create index grocery_list_manual_items_household_period_idx
on public.grocery_list_manual_items(household_id, plan_start, created_at);

alter table public.grocery_list_manual_items enable row level security;
revoke all on public.grocery_list_manual_items from anon, authenticated;
grant select, insert, update, delete on public.grocery_list_manual_items to authenticated;

create policy "Household members can read manual grocery items"
on public.grocery_list_manual_items for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can add manual grocery items"
on public.grocery_list_manual_items for insert to authenticated
with check (
	public.is_household_member(household_id)
	and created_by = (select auth.uid())
);

create policy "Household members can update manual grocery items"
on public.grocery_list_manual_items for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Household members can remove manual grocery items"
on public.grocery_list_manual_items for delete to authenticated
using (public.is_household_member(household_id));
