-- Run SECOND, after 0033_estimator_role.sql. Site visit app for PMs and estimators:
-- customisable question templates, answers, photos with captions, and a report per visit.

-- 1. The visit itself now carries its answers. "form" is a frozen copy of the questions that were asked,
--    so editing a template later never changes an old report.
alter table site_visits
  add column if not exists template_id uuid,
  add column if not exists form jsonb,
  add column if not exists answers jsonb not null default '{}'::jsonb,
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists summary text,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists lat double precision,
  add column if not exists lon double precision;

drop policy if exists site_visits_insert on site_visits;
create policy site_visits_insert on site_visits for insert
  with check (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));
drop policy if exists site_visits_update on site_visits;
create policy site_visits_update on site_visits for update
  using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));
-- delete stays owner / PM only.

-- 2. Question templates. Each person keeps their own; "shared" ones are visible to the whole company.
create table if not exists visit_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  owner_id uuid not null references profiles (id) on delete cascade,
  name text not null,
  trade text,
  shared boolean not null default false,
  sections jsonb not null default '[]'::jsonb,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists visit_templates_company_idx on visit_templates (company_id, owner_id);
alter table visit_templates enable row level security;
create policy visit_templates_select on visit_templates for select using (
  company_id = current_company_id()
  and current_profile_role() in ('owner', 'pm', 'estimator')
  and (owner_id = current_profile_id() or shared)
);
create policy visit_templates_insert on visit_templates for insert with check (
  company_id = current_company_id()
  and current_profile_role() in ('owner', 'pm', 'estimator')
  and owner_id = current_profile_id()
);
create policy visit_templates_update on visit_templates for update using (
  company_id = current_company_id()
  and (owner_id = current_profile_id() or current_profile_role() = 'owner')
);
create policy visit_templates_delete on visit_templates for delete using (
  company_id = current_company_id()
  and (owner_id = current_profile_id() or current_profile_role() = 'owner')
);

-- 3. Photos taken during a visit.
create table if not exists visit_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  visit_id uuid not null references site_visits (id) on delete cascade,
  path text not null,
  caption text,
  area text,
  lat double precision,
  lon double precision,
  taken_at timestamptz not null default now(),
  created_by uuid references profiles (id) on delete set null
);
create index if not exists visit_photos_visit_idx on visit_photos (visit_id, taken_at);
alter table visit_photos enable row level security;
create policy visit_photos_select on visit_photos for select
  using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));
create policy visit_photos_insert on visit_photos for insert
  with check (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));
create policy visit_photos_update on visit_photos for update
  using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));
create policy visit_photos_delete on visit_photos for delete
  using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm', 'estimator'));

-- 4. Private storage for the pictures. Object paths start with "<company_id>/<visit_id>/...".
insert into storage.buckets (id, name, public) values ('visit-photos', 'visit-photos', false) on conflict (id) do nothing;
create policy "read own company visit photos" on storage.objects
  for select using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = current_company_id()::text and current_profile_role() in ('owner', 'pm', 'estimator'));
create policy "write own company visit photos" on storage.objects
  for insert with check (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = current_company_id()::text and current_profile_role() in ('owner', 'pm', 'estimator'));
create policy "delete own company visit photos" on storage.objects
  for delete using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = current_company_id()::text and current_profile_role() in ('owner', 'pm', 'estimator'));

notify pgrst, 'reload schema';
