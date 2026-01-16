alter table if exists leads
  add column if not exists location text,
  add column if not exists linkedin_url text,
  add column if not exists notes text,
  add column if not exists status text default 'new',
  add column if not exists relevance_score float4;

