-- Lets the owner and PM see each crew PIN and kiosk login code again on the Team page.
-- The value is encrypted by the app (AES-256-GCM, key kept on the server), so the database only ever holds
-- ciphertext. A separate table, not a column on profiles, because every signed-in session in a company
-- (including the Foreman phone and the kiosk) can read profiles. Here only Owner/PM can read or write.
create table if not exists pin_vault (
  profile_id uuid primary key references profiles (id) on delete cascade,
  company_id uuid not null references companies (id) on delete cascade,
  pin_enc text not null,
  updated_at timestamptz not null default now()
);
create index if not exists pin_vault_company_idx on pin_vault (company_id);

alter table pin_vault enable row level security;

create policy pin_vault_select on pin_vault for select using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
create policy pin_vault_insert on pin_vault for insert with check (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
create policy pin_vault_update on pin_vault for update using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
create policy pin_vault_delete on pin_vault for delete using (company_id = current_company_id() and current_profile_role() in ('owner', 'pm'));
