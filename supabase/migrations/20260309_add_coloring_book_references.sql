-- Migration: 20260309_add_coloring_book_references.sql
create table if not exists public.coloring_book_references (
  id uuid primary key default gen_random_uuid(),
  coloring_book_id uuid not null references public.coloring_books (id) on delete cascade,
  storage_path text,
  public_url text,
  source_type text not null check (source_type in ('url', 'upload')),
  source_url text,
  normalized_source_url text,
  storage_fingerprint text,
  filename text,
  created_at timestamptz not null default now()
);

create index if not exists coloring_book_references_book_idx
  on public.coloring_book_references (coloring_book_id, created_at desc);

create unique index if not exists coloring_book_references_url_unique_idx
  on public.coloring_book_references (coloring_book_id, normalized_source_url)
  where normalized_source_url is not null;

create unique index if not exists coloring_book_references_fingerprint_unique_idx
  on public.coloring_book_references (coloring_book_id, storage_fingerprint)
  where storage_fingerprint is not null;
