alter table public.recipes
	add column image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', false, 5242880, array['image/jpeg']::text[])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Household members can view recipe photos"
on storage.objects for select to authenticated
using (
	bucket_id = 'recipe-images'
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id::text = (storage.foldername(name))[2]
		  and recipe.household_id::text = (storage.foldername(name))[1]
		  and public.is_household_member(recipe.household_id)
	)
);

create policy "Household members can upload recipe photos"
on storage.objects for insert to authenticated
with check (
	bucket_id = 'recipe-images'
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id::text = (storage.foldername(name))[2]
		  and recipe.household_id::text = (storage.foldername(name))[1]
		  and public.is_household_member(recipe.household_id)
	)
);

create policy "Household members can delete recipe photos"
on storage.objects for delete to authenticated
using (
	bucket_id = 'recipe-images'
	and exists (
		select 1
		from public.recipes as recipe
		where recipe.id::text = (storage.foldername(name))[2]
		  and recipe.household_id::text = (storage.foldername(name))[1]
		  and public.is_household_member(recipe.household_id)
	)
);
