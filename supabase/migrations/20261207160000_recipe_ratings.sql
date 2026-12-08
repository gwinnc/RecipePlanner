create table public.recipe_ratings (
	recipe_id uuid not null references public.recipes(id) on delete cascade,
	user_id uuid not null references auth.users(id) on delete cascade,
	rating smallint not null check (rating between 1 and 5),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	primary key (recipe_id, user_id)
);

create index recipe_ratings_user_id_idx on public.recipe_ratings(user_id);

alter table public.recipe_ratings enable row level security;
revoke all on public.recipe_ratings from anon, authenticated;
grant select, insert, update, delete on public.recipe_ratings to authenticated;

create policy "Household members can read recipe ratings"
on public.recipe_ratings for select to authenticated
using (
	exists (
		select 1
		from public.recipes as recipe
		where recipe.id = recipe_id
		  and public.is_household_member(recipe.household_id)
	)
);

create policy "Household members can add their own recipe ratings"
on public.recipe_ratings for insert to authenticated
with check (
	user_id = (select auth.uid())
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id = recipe_id
		  and public.is_household_member(recipe.household_id)
	)
);

create policy "Users can update their own household recipe ratings"
on public.recipe_ratings for update to authenticated
using (
	user_id = (select auth.uid())
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id = recipe_id
		  and public.is_household_member(recipe.household_id)
	)
)
with check (
	user_id = (select auth.uid())
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id = recipe_id
		  and public.is_household_member(recipe.household_id)
	)
);

create policy "Users can delete their own household recipe ratings"
on public.recipe_ratings for delete to authenticated
using (
	user_id = (select auth.uid())
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id = recipe_id
		  and public.is_household_member(recipe.household_id)
	)
);
