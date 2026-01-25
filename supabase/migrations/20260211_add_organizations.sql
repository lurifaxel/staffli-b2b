-- File: 20260211_add_organizations.sql
create table if not exists public.organizations (
  id bigserial primary key,
  name text not null unique,
  description text,
  fan_motifs text,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists organizations_name_idx on public.organizations (name);

