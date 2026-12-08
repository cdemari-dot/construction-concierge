-- Run in the Supabase SQL editor. A deactivated person loses all access, even if their login still works.
-- Also removes the rule that let anyone edit their own profile row (including role and status);
-- the app never used it, and it would let a deactivated person switch themselves back on.
create or replace function current_company_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select p.company_id from profiles p join companies c on c.id = p.company_id
  where p.auth_user_id = auth.uid() and p.status = 'active' and c.access_status = 'active'
  limit 1;
$$;

create or replace function current_profile_id()
returns uuid language sql stable security definer set search_path = public
as $$ select id from profiles where auth_user_id = auth.uid() and status = 'active' limit 1; $$;

create or replace function current_profile_role()
returns user_role language sql stable security definer set search_path = public
as $$ select role from profiles where auth_user_id = auth.uid() and status = 'active' limit 1; $$;

-- A deactivated person is sent to the "paused" page by the app.
create or replace function my_access_status()
returns text language sql stable security definer set search_path = public
as $$
  select case when p.status <> 'active' then 'paused' else c.access_status end
  from profiles p join companies c on c.id = p.company_id
  where p.auth_user_id = auth.uid()
  limit 1;
$$;

drop policy if exists profiles_update_self on profiles;
notify pgrst, 'reload schema';
