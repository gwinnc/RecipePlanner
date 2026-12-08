create table public.grocery_list_item_notes (
	household_id uuid not null references public.households(id) on delete cascade,
	plan_start date not null,
	item_key text not null,
	buy_as text not null check (char_length(btrim(buy_as)) between 1 and 120),
	primary key (household_id, plan_start, item_key)
);

alter table public.grocery_list_item_notes enable row level security;
revoke all on public.grocery_list_item_notes from anon, authenticated;
grant select, insert, update, delete on public.grocery_list_item_notes to authenticated;

create policy "Household members can read grocery item notes"
on public.grocery_list_item_notes for select to authenticated
using (public.is_household_member(household_id));

create policy "Household members can add grocery item notes"
on public.grocery_list_item_notes for insert to authenticated
with check (public.is_household_member(household_id));

create policy "Household members can update grocery item notes"
on public.grocery_list_item_notes for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Household members can remove grocery item notes"
on public.grocery_list_item_notes for delete to authenticated
using (public.is_household_member(household_id));
