-- Run in the Supabase SQL editor. Gives Construction Concierge its own admin login, separate from any
-- customer company: the address is a platform admin, and platform admins may create their login
-- without a company invite. (Email confirmation still applies, so only the mailbox owner can finish.)
insert into platform_admins (email) values ('hello@constructionconcierge.ai') on conflict do nothing;

create or replace function block_uninvited_signups()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from platform_admins where lower(email) = lower(new.email)) then
    return new;
  end if;
  if not exists (
    select 1 from profiles
    where auth_user_id is null
      and email is not null
      and lower(email) = lower(new.email)
  ) then
    raise exception 'Sign-up is by invitation only. Ask your company owner to invite you.';
  end if;
  return new;
end;
$$;
