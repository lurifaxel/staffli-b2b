create table if not exists public.lead_images (
  id bigserial primary key,
  lead_id bigint not null references public.leads (id) on delete cascade,
  club_name text not null,
  prompt text not null,
  image_url text not null,
  storage_path text not null,
  model text not null default 'nano-banana',
  created_at timestamptz not null default now()
);

create index if not exists lead_images_lead_id_created_at_idx
  on public.lead_images (lead_id, created_at desc);
