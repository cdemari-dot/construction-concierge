-- Run in the Supabase SQL editor. Lets a platform admin (see 0021) add a new customer company with its
-- owner. The owner then makes their own password at /accept-invite with the same email.
create or replace function admin_create_company(p_company text, p_owner_name text, p_owner_email text)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text := lower(trim(p_owner_email));
  v_company uuid;
begin
  if not exists (select 1 from platform_admins where lower(email) = lower(auth.email())) then
    raise exception 'Not authorized';
  end if;
  if coalesce(trim(p_company), '') = '' or coalesce(trim(p_owner_name), '') = '' or v_email !~ '^[^@ ,]+@[^@ ,]+\.[^@ ,]+$' then
    raise exception 'Enter a company name, the owner''s name and a valid email';
  end if;
  if exists (select 1 from profiles where lower(email) = v_email) or exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'That email is already in use';
  end if;

  insert into companies (name) values (trim(p_company)) returning id into v_company;
  insert into profiles (company_id, full_name, email, role) values (v_company, trim(p_owner_name), v_email, 'owner');
  insert into cash_flow_assumptions (company_id) values (v_company);
  return v_company;
end;
$$;
revoke all on function admin_create_company(text, text, text) from public, anon;
grant execute on function admin_create_company(text, text, text) to authenticated;
notify pgrst, 'reload schema';
