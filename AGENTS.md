# Agent Guide

Welcome! This repo is a Next.js 16 App Router app for internal B2B sales automation. Use this guide to make safe, consistent changes.

## Project essentials
- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, ESLint.
- **Core services:** Supabase (DB + Storage), Gemini API, Tavily API, One.com IMAP.
- **Key behavior:** Email drafts are appended via IMAP (`imap-simple`); do not use SMTP.

## Data + integrations
- **Supabase Storage:** Upload images/PDFs as `Blob` objects via the JS SDK.
- **AI research:** Use Tavily for live web search; avoid generic scraping.
- **Email drafts:** Append messages to the `Drafts` folder using IMAP.

## Change guidance
- Always verify that changes work.
- Keep edits minimal and aligned with existing patterns in `app/`.
- If you add new env vars, update `README.md`.
- Keep documentation up to date, e.g. everything in `README.md` (e.g. features etc.), docstrings for functions etc.
- Add brief comments in-line in code only where logic is non-obvious.
- Prefer TypeScript types at module boundaries.

## Docs
- Refer to `README.md` for setup, environment, scripts, and run instructions.
