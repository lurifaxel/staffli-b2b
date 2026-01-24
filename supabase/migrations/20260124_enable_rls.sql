-- Enable RLS on all main tables to secure them primarily for Service Role access.

alter table if exists public.leads enable row level security;
alter table if exists public.coloring_books enable row level security;
alter table if exists public.lead_images enable row level security;

-- NOTE: By default, enabling RLS denies all access to 'anon' and 'authenticated' roles
-- unless a policy is created. 
-- Since this app uses the Service Role Key (Supabase Admin) in API routes,
-- it will bypass RLS and continue to work.
-- This prevents any unauthorized client-side access.
