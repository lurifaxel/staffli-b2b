-- File: 20260125_add_content_to_organizations.sql
alter table public.organizations add column if not exists content text;
