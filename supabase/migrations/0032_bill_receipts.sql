-- A receipt or vendor invoice (photo or PDF) can be attached to a bill.
alter table bills add column if not exists receipt_path text;

insert into storage.buckets (id, name, public) values ('bill-receipts', 'bill-receipts', false) on conflict (id) do nothing;

-- Object paths start with "<company_id>/...". Owner and PM only: receipts hold what the company pays.
create policy "read own company bill receipts" on storage.objects
  for select using (bucket_id = 'bill-receipts' and (storage.foldername(name))[1] = current_company_id()::text and current_profile_role() in ('owner', 'pm'));
create policy "write own company bill receipts" on storage.objects
  for insert with check (bucket_id = 'bill-receipts' and (storage.foldername(name))[1] = current_company_id()::text and current_profile_role() in ('owner', 'pm'));
