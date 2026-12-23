-- Run in the Supabase SQL editor. Gives every person an employee number
-- (EMP-001, EMP-002, …) assigned by the database, never typed in by hand.
-- Kiosk logins are devices, so they stay without a number.
-- Existing people keep any number already on file; anyone missing one is
-- numbered in join order. Apply this before deploying the matching app code.

alter table profiles
  add column if not exists employee_number text;

create unique index if not exists profiles_employee_number_per_company
  on profiles (company_id, employee_number)
  where employee_number is not null;

create or replace function format_employee_number(n integer)
returns text
language sql
immutable
as $$
  select 'EMP-' || lpad(n::text, greatest(3, length(n::text)), '0');
$$;

create or replace function next_employee_seq(p_company uuid)
returns integer
language sql
stable
set search_path = public
as $$
  select coalesce(max((regexp_match(employee_number, '^EMP-([0-9]+)$'))[1]::integer), 0) + 1
  from profiles
  where company_id = p_company
    and employee_number ~ '^EMP-[0-9]+$';
$$;

create or replace function assign_employee_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Numbers never change once assigned.
  if tg_op = 'UPDATE' and old.employee_number is not null then
    new.employee_number := old.employee_number;
    return new;
  end if;

  -- Device logins are not employees.
  if new.role = 'kiosk' then
    new.employee_number := null;
    return new;
  end if;

  -- Keep a number that was already supplied (seed / backfill).
  if new.employee_number is not null and btrim(new.employee_number) <> '' then
    new.employee_number := btrim(new.employee_number);
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('employee_number:' || new.company_id::text));
  new.employee_number := format_employee_number(next_employee_seq(new.company_id));
  return new;
end;
$$;

revoke all on function format_employee_number(integer) from public, anon, authenticated;
revoke all on function next_employee_seq(uuid) from public, anon, authenticated;
revoke all on function assign_employee_number() from public, anon, authenticated;

drop trigger if exists profiles_assign_employee_number on profiles;
create trigger profiles_assign_employee_number
  before insert or update on profiles
  for each row execute function assign_employee_number();

-- Backfill anyone who does not have a number yet, oldest first, per company.
do $$
declare
  r record;
  n integer;
begin
  for r in
    select id, company_id
    from profiles
    where role <> 'kiosk'
      and (employee_number is null or btrim(employee_number) = '')
    order by company_id, created_at, id
  loop
    perform pg_advisory_xact_lock(hashtext('employee_number:' || r.company_id::text));
    n := next_employee_seq(r.company_id);
    update profiles
      set employee_number = format_employee_number(n)
      where id = r.id
        and (employee_number is null or btrim(employee_number) = '');
  end loop;
end $$;

-- Clocked-in view: include the employee number next to the name.
create or replace view who_is_clocked_in
with (security_invoker = true) as
select
  te.id as time_entry_id,
  te.company_id,
  te.job_id,
  j.name as job_name,
  te.worker_id,
  p.full_name as worker_name,
  p.role as worker_role,
  te.clock_in_at,
  te.geofence_ok,
  p.employee_number as worker_employee_number
from time_entries te
join jobs j on j.id = te.job_id
join profiles p on p.id = te.worker_id
where te.clock_out_at is null;

notify pgrst, 'reload schema';
