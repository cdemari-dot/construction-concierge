-- LiUNA Local 183 / 506 demolition Total Package rates, effective-dated, with
-- Day / Night shift detection. Union workers no longer need a typed hourly
-- cost: job labour cost reads the active schedule for the work date and shift.
-- Apply this before deploying the matching app code.

-- Worker labour assignment lives on pay_rates (Owner/PM only), not profiles,
-- because every signed-in session in a company can read profiles.
alter table pay_rates
  alter column hourly_rate drop not null;

alter table pay_rates
  drop constraint if exists pay_rates_hourly_rate_check;

alter table pay_rates
  add constraint pay_rates_hourly_rate_check check (hourly_rate is null or hourly_rate >= 0);

alter table pay_rates
  add column if not exists labour_source text not null default 'non_union',
  add column if not exists union_local text,
  add column if not exists union_classification text not null default 'journeyperson';

alter table pay_rates
  drop constraint if exists pay_rates_labour_source_check;
alter table pay_rates
  add constraint pay_rates_labour_source_check check (labour_source in ('non_union', 'union'));

alter table pay_rates
  drop constraint if exists pay_rates_union_local_check;
alter table pay_rates
  add constraint pay_rates_union_local_check check (union_local is null or union_local in ('183', '506'));

-- Job-level default. Null labour_source means "use each worker's Team setting".
alter table jobs
  add column if not exists default_labour_source text,
  add column if not exists default_union_local text,
  add column if not exists default_union_classification text;

alter table jobs drop constraint if exists jobs_default_labour_source_check;
alter table jobs
  add constraint jobs_default_labour_source_check
  check (default_labour_source is null or default_labour_source in ('non_union', 'union'));

alter table jobs drop constraint if exists jobs_default_union_local_check;
alter table jobs
  add constraint jobs_default_union_local_check
  check (default_union_local is null or default_union_local in ('183', '506'));

-- Shift override: auto detects Day vs Night from clock-in in America/Toronto.
alter table time_entries
  add column if not exists shift_type text not null default 'auto',
  add column if not exists labour_source text,
  add column if not exists union_local text,
  add column if not exists union_classification text;

alter table time_entries drop constraint if exists time_entries_shift_type_check;
alter table time_entries
  add constraint time_entries_shift_type_check check (shift_type in ('auto', 'day', 'night'));

alter table time_entries drop constraint if exists time_entries_labour_source_check;
alter table time_entries
  add constraint time_entries_labour_source_check
  check (labour_source is null or labour_source in ('non_union', 'union'));

alter table time_entries drop constraint if exists time_entries_union_local_check;
alter table time_entries
  add constraint time_entries_union_local_check
  check (union_local is null or union_local in ('183', '506'));

alter table schedule_entries
  add column if not exists shift_type text not null default 'auto';

alter table schedule_entries drop constraint if exists schedule_entries_shift_type_check;
alter table schedule_entries
  add constraint schedule_entries_shift_type_check check (shift_type in ('auto', 'day', 'night'));

create table if not exists union_rate_schedules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  union_local text not null check (union_local in ('183', '506')),
  classification text not null,
  classification_label text not null,
  effective_from date not null,
  effective_to date not null,
  base_wage numeric(8, 2) not null check (base_wage >= 0),
  total_package numeric(8, 2) not null check (total_package >= 0),
  night_package_addon numeric(8, 2) not null default 0 check (night_package_addon >= 0),
  late_night_package_addon numeric(8, 2) check (late_night_package_addon is null or late_night_package_addon >= 0),
  updated_at timestamptz not null default now(),
  constraint union_rate_schedules_dates check (effective_to >= effective_from),
  unique (company_id, union_local, classification, effective_from)
);
create index if not exists union_rate_schedules_lookup_idx
  on union_rate_schedules (company_id, union_local, classification, effective_from, effective_to);

alter table union_rate_schedules enable row level security;

-- Official CBA figures, still Owner/PM only so a kiosk or foreman session
-- cannot read labour cost through job_labour_cost (security_invoker).
drop policy if exists union_rate_schedules_select on union_rate_schedules;
create policy union_rate_schedules_select on union_rate_schedules
  for select using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
drop policy if exists union_rate_schedules_insert on union_rate_schedules;
create policy union_rate_schedules_insert on union_rate_schedules
  for insert with check (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
drop policy if exists union_rate_schedules_update on union_rate_schedules;
create policy union_rate_schedules_update on union_rate_schedules
  for update using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'))
  with check (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
drop policy if exists union_rate_schedules_delete on union_rate_schedules;
create policy union_rate_schedules_delete on union_rate_schedules
  for delete using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));

create or replace function seed_company_union_rates(p_company uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into union_rate_schedules (
    company_id, union_local, classification, classification_label,
    effective_from, effective_to, base_wage, total_package,
    night_package_addon, late_night_package_addon
  )
  select p_company, v.union_local, v.classification, v.classification_label,
         v.effective_from, v.effective_to, v.base_wage, v.total_package,
         v.night_package_addon, v.late_night_package_addon
  from (values
    -- Local 506 journeyperson (verified year-by-year Total Package)
    ('506', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2025-05-01'::date, '2026-04-30'::date, 40.64, 60.69, 5.50, 6.05),
    ('506', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2026-05-01'::date, '2027-04-30'::date, 41.59, 62.19, 5.50, 6.05),
    ('506', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2027-05-01'::date, '2028-04-30'::date, 42.77, 63.94, 5.50, 6.05),
    -- Local 506 other classifications: 2026-27 package carried across the agreement
    ('506', 'truck_driver_torch_1', 'Truck / Rock Truck Driver & Torchperson Level 1', '2025-05-01'::date, '2026-04-30'::date, 44.02, 64.86, 5.50, 6.05),
    ('506', 'truck_driver_torch_1', 'Truck / Rock Truck Driver & Torchperson Level 1', '2026-05-01'::date, '2027-04-30'::date, 44.02, 64.86, 5.50, 6.05),
    ('506', 'truck_driver_torch_1', 'Truck / Rock Truck Driver & Torchperson Level 1', '2027-05-01'::date, '2028-04-30'::date, 44.02, 64.86, 5.50, 6.05),
    ('506', 'torch_2', 'Torchperson Level 2', '2025-05-01'::date, '2026-04-30'::date, 44.44, 65.32, 5.50, 6.05),
    ('506', 'torch_2', 'Torchperson Level 2', '2026-05-01'::date, '2027-04-30'::date, 44.44, 65.32, 5.50, 6.05),
    ('506', 'torch_2', 'Torchperson Level 2', '2027-05-01'::date, '2028-04-30'::date, 44.44, 65.32, 5.50, 6.05),
    ('506', 'torch_3', 'Torchperson Level 3', '2025-05-01'::date, '2026-04-30'::date, 46.12, 67.17, 5.50, 6.05),
    ('506', 'torch_3', 'Torchperson Level 3', '2026-05-01'::date, '2027-04-30'::date, 46.12, 67.17, 5.50, 6.05),
    ('506', 'torch_3', 'Torchperson Level 3', '2027-05-01'::date, '2028-04-30'::date, 46.12, 67.17, 5.50, 6.05),
    ('506', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2025-05-01'::date, '2026-04-30'::date, 46.80, 67.92, 5.50, 6.05),
    ('506', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2026-05-01'::date, '2027-04-30'::date, 46.80, 67.92, 5.50, 6.05),
    ('506', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2027-05-01'::date, '2028-04-30'::date, 46.80, 67.92, 5.50, 6.05),
    ('506', 'demolition_foreperson', 'Demolition Foreperson', '2025-05-01'::date, '2026-04-30'::date, 51.48, 73.07, 5.50, 6.05),
    ('506', 'demolition_foreperson', 'Demolition Foreperson', '2026-05-01'::date, '2027-04-30'::date, 51.48, 73.07, 5.50, 6.05),
    ('506', 'demolition_foreperson', 'Demolition Foreperson', '2027-05-01'::date, '2028-04-30'::date, 51.48, 73.07, 5.50, 6.05),
    ('506', 'hazmat_foreperson', 'HAZMAT Foreperson', '2025-05-01'::date, '2026-04-30'::date, 45.75, 66.76, 5.50, 6.05),
    ('506', 'hazmat_foreperson', 'HAZMAT Foreperson', '2026-05-01'::date, '2027-04-30'::date, 45.75, 66.76, 5.50, 6.05),
    ('506', 'hazmat_foreperson', 'HAZMAT Foreperson', '2027-05-01'::date, '2028-04-30'::date, 45.75, 66.76, 5.50, 6.05),
    -- Local 183 journeyperson
    ('183', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2025-05-01'::date, '2026-04-30'::date, 38.98, 59.65, 4.95, null),
    ('183', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2026-05-01'::date, '2027-04-30'::date, 39.98, 61.15, 4.95, null),
    ('183', 'journeyperson', 'Demolition / HAZMAT Worker / Journeyperson', '2027-05-01'::date, '2028-04-30'::date, 41.21, 62.90, 4.95, null),
    -- Local 183 other classifications
    ('183', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2025-05-01'::date, '2026-04-30'::date, 45.77, 67.52, 4.95, null),
    ('183', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2026-05-01'::date, '2027-04-30'::date, 45.77, 67.52, 4.95, null),
    ('183', 'heavy_equipment_operator', 'Heavy Equipment Operator', '2027-05-01'::date, '2028-04-30'::date, 45.77, 67.52, 4.95, null),
    ('183', 'demolition_foreperson', 'Demolition Foreperson', '2025-05-01'::date, '2026-04-30'::date, 50.35, 72.56, 4.95, null),
    ('183', 'demolition_foreperson', 'Demolition Foreperson', '2026-05-01'::date, '2027-04-30'::date, 50.35, 72.56, 4.95, null),
    ('183', 'demolition_foreperson', 'Demolition Foreperson', '2027-05-01'::date, '2028-04-30'::date, 50.35, 72.56, 4.95, null),
    ('183', 'hazmat_foreperson', 'HAZMAT Foreperson', '2025-05-01'::date, '2026-04-30'::date, 43.98, 65.55, 4.95, null),
    ('183', 'hazmat_foreperson', 'HAZMAT Foreperson', '2026-05-01'::date, '2027-04-30'::date, 43.98, 65.55, 4.95, null),
    ('183', 'hazmat_foreperson', 'HAZMAT Foreperson', '2027-05-01'::date, '2028-04-30'::date, 43.98, 65.55, 4.95, null)
  ) as v(union_local, classification, classification_label, effective_from, effective_to, base_wage, total_package, night_package_addon, late_night_package_addon)
  on conflict (company_id, union_local, classification, effective_from) do nothing;
end;
$$;

revoke all on function seed_company_union_rates(uuid) from public, anon, authenticated;

create or replace function companies_seed_union_rates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform seed_company_union_rates(new.id);
  return new;
end;
$$;

drop trigger if exists companies_seed_union_rates on companies;
create trigger companies_seed_union_rates
  after insert on companies
  for each row execute function companies_seed_union_rates();

select seed_company_union_rates(id) from companies;

-- Toronto wall clock for a punch. Immutable so the labour-cost view can use it.
create or replace function toronto_work_date(ts timestamptz)
returns date
language sql
immutable
as $$
  select (ts at time zone 'America/Toronto')::date;
$$;

create or replace function toronto_weekday(ts timestamptz)
returns int
language sql
immutable
as $$
  select extract(dow from (ts at time zone 'America/Toronto'))::int;
$$;

create or replace function toronto_minutes(ts timestamptz)
returns int
language sql
immutable
as $$
  select (
    extract(hour from (ts at time zone 'America/Toronto')) * 60
    + extract(minute from (ts at time zone 'America/Toronto'))
  )::int;
$$;

-- Day / night / late_night for a local, clock-in, and optional override.
create or replace function detect_union_shift(p_local text, p_clock_in timestamptz, p_override text)
returns text
language plpgsql
immutable
as $$
declare
  mins int := toronto_minutes(p_clock_in);
  dow int := toronto_weekday(p_clock_in);
  late_506 boolean := mins >= 21 * 60 and dow between 0 and 4;
  night_506 boolean := mins >= 12 * 60;
  night_183 boolean :=
    ((dow between 1 and 6) and (mins >= 16 * 60 or mins < 6 * 60))
    or ((dow = 0 or dow between 1 and 5) and (mins >= 21 * 60 or mins < 6 * 60));
begin
  if p_override = 'day' then
    return 'day';
  end if;
  if p_local = '506' then
    if p_override = 'night' then
      return case when late_506 then 'late_night' else 'night' end;
    end if;
    if late_506 then return 'late_night'; end if;
    if night_506 then return 'night'; end if;
    return 'day';
  end if;
  if p_override = 'night' then
    return 'night';
  end if;
  return case when night_183 then 'night' else 'day' end;
end;
$$;

-- Resolved hourly loaded rate for one punch. Union uses Total Package for the
-- work date + shift; non-union falls back to pay_rates.hourly_rate.
create or replace function time_entry_hourly_rate(te time_entries)
returns numeric
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  job_src text;
  job_local text;
  job_class text;
  worker_src text;
  worker_local text;
  worker_class text;
  worker_rate numeric;
  src text;
  loc text;
  cls text;
  override text;
  sched_shift text;
  work_date date;
  kind text;
  pkg numeric;
  night_add numeric;
  late_add numeric;
begin
  select j.default_labour_source, j.default_union_local, j.default_union_classification
    into job_src, job_local, job_class
  from jobs j where j.id = te.job_id;

  select pr.labour_source, pr.union_local, pr.union_classification, pr.hourly_rate
    into worker_src, worker_local, worker_class, worker_rate
  from pay_rates pr where pr.profile_id = te.worker_id;

  src := coalesce(te.labour_source, job_src, worker_src, 'non_union');
  loc := coalesce(te.union_local, job_local, worker_local);
  cls := coalesce(te.union_classification, job_class, worker_class, 'journeyperson');

  if src is distinct from 'union' then
    return worker_rate;
  end if;
  if loc is null then
    return null;
  end if;

  work_date := toronto_work_date(te.clock_in_at);
  override := coalesce(te.shift_type, 'auto');
  if override = 'auto' then
    select se.shift_type into sched_shift
    from schedule_entries se
    where se.job_id = te.job_id
      and se.worker_id = te.worker_id
      and se.work_date = work_date
    limit 1;
    if sched_shift in ('day', 'night') then
      override := sched_shift;
    end if;
  end if;

  kind := detect_union_shift(loc, te.clock_in_at, override);

  select urs.total_package, urs.night_package_addon, urs.late_night_package_addon
    into pkg, night_add, late_add
  from union_rate_schedules urs
  where urs.company_id = te.company_id
    and urs.union_local = loc
    and urs.classification = cls
    and urs.effective_from <= work_date
    and urs.effective_to >= work_date
  order by urs.effective_from desc
  limit 1;

  if pkg is null then
    return null;
  end if;
  if kind = 'late_night' then
    return round(pkg + coalesce(late_add, night_add, 0), 2);
  end if;
  if kind = 'night' then
    return round(pkg + coalesce(night_add, 0), 2);
  end if;
  return pkg;
end;
$$;

create or replace view job_labour_cost
with (security_invoker = true) as
select
  te.company_id,
  te.job_id,
  sum(extract(epoch from (coalesce(te.clock_out_at, least(now(), te.clock_in_at + interval '16 hours')) - te.clock_in_at)) / 3600.0) as hours,
  sum(extract(epoch from (coalesce(te.clock_out_at, least(now(), te.clock_in_at + interval '16 hours')) - te.clock_in_at)) / 3600.0 * coalesce(time_entry_hourly_rate(te), 0)) as labour_cost,
  count(*) filter (where time_entry_hourly_rate(te) is null) as unrated_shifts,
  count(*) filter (where te.clock_out_at is null) as open_shifts,
  coalesce(sum(coalesce(time_entry_hourly_rate(te), 0)) filter (where te.clock_out_at is null and now() < te.clock_in_at + interval '16 hours'), 0) as open_rate
from time_entries te
group by te.company_id, te.job_id;

notify pgrst, 'reload schema';
