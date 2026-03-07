-- Migration: 20260307_add_organizations_fanbase_comparison.sql
alter table if exists organizations
  add column if not exists fanbase_comparison text;
