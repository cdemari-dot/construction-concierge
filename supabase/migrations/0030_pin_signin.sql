-- Run in the Supabase SQL editor. PIN-only sign-in for foremen on a phone that has been set up.
-- Five wrong PINs in 15 minutes locks PIN sign-in for that company for the rest of the window.
-- Only the server (service role) can call this; browsers cannot.
create table if not exists pin_attempts (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies (id) on delete cascade,
  tried_at timestamptz not null default now()
);
alter table pin_attempts enable row level security; -- no policies: not readable through the API

create or replace function verify_foreman_pin(p_company uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v record;
begin
  perform pg_advisory_xact_lock(hashtext(p_company::text));
  if (select count(*) from pin_attempts where company_id = p_company and tried_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('locked', true);
  end if;
  select p.id, p.email, p.auth_user_id into v
  from profiles p join companies c on c.id = p.company_id
  where p.company_id = p_company and c.access_status = 'active' and p.role = 'foreman' and p.status = 'active'
    and p.pin_hash is not null and p.pin_hash = crypt(p_pin, p.pin_hash)
  limit 1;
  if v.id is null then
    insert into pin_attempts (company_id) values (p_company);
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'id', v.id, 'email', v.email, 'auth_user_id', v.auth_user_id);
end;
$$;
revoke all on function verify_foreman_pin(uuid, text) from public, anon, authenticated;
grant execute on function verify_foreman_pin(uuid, text) to service_role;
notify pgrst, 'reload schema';
