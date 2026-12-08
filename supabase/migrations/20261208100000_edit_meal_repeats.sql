alter table public.meal_plan_entries
add column if not exists repeat_group_id uuid,
add column if not exists repeat_mode text not null default 'once' check (repeat_mode in ('once', 'daily', 'weekdays')),
add column if not exists repeat_until date,
add column if not exists repeat_weekdays integer[] not null default '{}' check (repeat_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]);

create index if not exists meal_plan_entries_repeat_group_idx
on public.meal_plan_entries(household_id, repeat_group_id)
where repeat_group_id is not null;

with repeated_patterns as (
	select
		household_id,
		recipe_id,
		meal_type,
		multiplier,
		gen_random_uuid() as repeat_group_id,
		min(planned_date) as start_date,
		max(planned_date) as repeat_until,
		count(distinct planned_date) as planned_date_count,
		array_agg(distinct extract(dow from planned_date)::integer) as repeat_weekdays
	from public.meal_plan_entries
	where repeat_group_id is null
	group by household_id, recipe_id, meal_type, multiplier
	having count(distinct planned_date) > 1
		and max(planned_date) - min(planned_date) <= 13
)
update public.meal_plan_entries as meal
set
	repeat_group_id = pattern.repeat_group_id,
	repeat_mode = case
		when pattern.planned_date_count = pattern.repeat_until - pattern.start_date + 1 then 'daily'
		else 'weekdays'
	end,
	repeat_until = pattern.repeat_until,
	repeat_weekdays = pattern.repeat_weekdays
from repeated_patterns as pattern
where meal.household_id = pattern.household_id
	and meal.recipe_id = pattern.recipe_id
	and meal.meal_type = pattern.meal_type
	and meal.multiplier = pattern.multiplier
	and meal.planned_date between pattern.start_date and pattern.repeat_until
	and meal.repeat_group_id is null;
