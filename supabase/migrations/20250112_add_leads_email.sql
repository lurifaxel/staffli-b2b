alter table if exists leads
  add column if not exists email text;
