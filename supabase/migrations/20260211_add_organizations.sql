create table if not exists public.organizations (
  id bigserial primary key,
  name text not null unique,
  description text,
  fan_motifs text,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_research_settings (
  id bigint primary key,
  prompt text not null,
  updated_at timestamptz not null default now()
);

insert into public.organization_research_settings (id, prompt)
values (
  1,
  'Provide a short description and context of the club, and highlight any special motifs fans of the club may enjoy.\nOrganization: {{organization}}'
)
on conflict (id) do nothing;

create index if not exists organizations_name_idx on public.organizations (name);
