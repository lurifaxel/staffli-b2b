create table if not exists public.coloring_books (
  id uuid primary key default gen_random_uuid(),
  lead_id bigint references public.leads (id) on delete set null,
  organization text not null,
  seed_prompt text,
  structure jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coloring_books_lead_id_idx on public.coloring_books (lead_id);
create index if not exists coloring_books_organization_idx on public.coloring_books (organization);

-- Add updated_at trigger logic if needed, but manual updates are fine for now.
