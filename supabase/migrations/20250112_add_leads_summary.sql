alter table if exists leads
  add column if not exists summary text;
