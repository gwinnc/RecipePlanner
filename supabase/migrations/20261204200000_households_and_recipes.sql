create table public.households (
	id uuid primary key default gen_random_uuid(),
	name text not null check (char_length(trim(name)) between 1 and 80),
	created_at timestamptz not null default now()
);

create table public.household_members (
	household_id uuid not null references public.households(id) on delete cascade,
	user_id uuid not null references auth.users(id) on delete cascade,
	role text not null default 'member' check (role in ('owner', 'member')),
	joined_at timestamptz not null default now(),
	primary key (household_id, user_id)
);

create index household_members_user_id_idx on public.household_members(user_id);

create table public.household_invites (
	token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
	household_id uuid not null references public.households(id) on delete cascade,
	created_by uuid not null references auth.users(id) on delete cascade,
	expires_at timestamptz not null default (now() + interval '7 days'),
	created_at timestamptz not null default now()
);

create table public.recipes (
	id uuid primary key default gen_random_uuid(),
	household_id uuid not null references public.households(id) on delete cascade,
	created_by uuid not null default auth.uid() references auth.users(id),
	title text not null check (char_length(trim(title)) between 1 and 100),
	description text not null default '',
	prep_time integer check (prep_time is null or prep_time between 0 and 1440),
	servings integer not null default 4 check (servings between 1 and 100),
	tags text[] not null default '{}',
	ingredients jsonb not null default '[]'::jsonb check (jsonb_typeof(ingredients) = 'array'),
	instructions text not null default '',
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create index recipes_household_id_created_at_idx on public.recipes(household_id, created_at desc);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.recipes enable row level security;

revoke all on public.households, public.household_members, public.household_invites, public.recipes from anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;

create or replace function public.is_household_member(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
	select exists (
		select 1
		from public.household_members
		where household_id = target_household_id
		  and user_id = (select auth.uid())
	);
$$;

create or replace function public.is_household_owner(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
	select exists (
		select 1
		from public.household_members
		where household_id = target_household_id
		  and user_id = (select auth.uid())
		  and role = 'owner'
	);
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.is_household_owner(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_owner(uuid) to authenticated;

create policy "Members can read their households"
on public.households for select to authenticated
using (public.is_household_member(id));

create policy "Members can read household memberships"
on public.household_members for select to authenticated
using (public.is_household_member(household_id));

create policy "Members can read household recipes"
on public.recipes for select to authenticated
using (public.is_household_member(household_id));

create policy "Members can add household recipes"
on public.recipes for insert to authenticated
with check (public.is_household_member(household_id) and created_by = (select auth.uid()));

create policy "Members can update household recipes"
on public.recipes for update to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

create policy "Members can delete household recipes"
on public.recipes for delete to authenticated
using (public.is_household_member(household_id));

create or replace function public.create_household(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
	new_household_id uuid;
	current_user_id uuid := auth.uid();
begin
	if current_user_id is null then
		raise exception 'Sign in is required to create a household.';
	end if;
	if p_name is null or char_length(trim(p_name)) not between 1 and 80 then
		raise exception 'Household name must be between 1 and 80 characters.';
	end if;

	insert into public.households(name) values (trim(p_name)) returning id into new_household_id;
	insert into public.household_members(household_id, user_id, role)
	values (new_household_id, current_user_id, 'owner');
	return new_household_id;
end;
$$;

create or replace function public.create_household_invite(p_token_hash text, p_household_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
	invite_expiry timestamptz;
begin
	if auth.uid() is null then
		raise exception 'Sign in is required to create an invite.';
	end if;
	if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
		raise exception 'Invite token is invalid.';
	end if;
	if not public.is_household_owner(p_household_id) then
		raise exception 'Only a household owner can create an invite.';
	end if;

	invite_expiry := now() + interval '7 days';
	insert into public.household_invites(token_hash, household_id, created_by, expires_at)
	values (p_token_hash, p_household_id, auth.uid(), invite_expiry);
	return invite_expiry;
end;
$$;

create or replace function public.join_household(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
	invited_household_id uuid;
begin
	if auth.uid() is null then
		raise exception 'Sign in is required to join a household.';
	end if;
	if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
		raise exception 'Invite token is invalid.';
	end if;

	select household_id into invited_household_id
	from public.household_invites
	where token_hash = p_token_hash and expires_at > now();

	if invited_household_id is null then
		raise exception 'This invite is invalid or has expired.';
	end if;

	insert into public.household_members(household_id, user_id, role)
	values (invited_household_id, auth.uid(), 'member')
	on conflict (household_id, user_id) do nothing;
	return invited_household_id;
end;
$$;

revoke all on function public.create_household(text) from public, anon;
revoke all on function public.create_household_invite(text, uuid) from public, anon;
revoke all on function public.join_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_household_invite(text, uuid) to authenticated;
grant execute on function public.join_household(text) to authenticated;
