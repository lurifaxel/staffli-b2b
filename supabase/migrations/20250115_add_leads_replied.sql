alter table if exists leads
  add column if not exists replied boolean not null default false;
