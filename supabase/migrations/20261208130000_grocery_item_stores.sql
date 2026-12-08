create table public.grocery_list_item_stores (
	household_id uuid not null references public.households(id) on delete cascade,
	plan_start date not null,
	item_key text not null,
	store_name text check (store_name is null or char_length(store_name) <= 120),
	primary key (household_id, plan_start, item_key)
);

alter table public.grocery_list_item_stores enable row level security;
revoke all on public.grocery_list_item_stores from anon, authenticated;
grant select, insert, update, delete on public.grocery_list_item_stores to authenticated;

create policy "Household members can read grocery item stores"
on public.grocery_list_item_stores for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can assign grocery item stores"
on public.grocery_list_item_stores for insert to authenticated
with check (public.is_household_member(household_id));

create policy "Household members can update grocery item stores"
on public.grocery_list_item_stores for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Household members can remove grocery item stores"
on public.grocery_list_item_stores for delete to authenticated
using (public.is_household_member(household_id));
