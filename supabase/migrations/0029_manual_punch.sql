-- Run in the Supabase SQL editor. Records who punched someone in or out by hand from the foreman app,
-- so manual hours can be told apart from tablet punches (which have a photo).
alter table time_entries
  add column if not exists manual_in_by uuid references profiles (id) on delete set null,
  add column if not exists manual_out_by uuid references profiles (id) on delete set null;
notify pgrst, 'reload schema';
