# Staffli B2B tool

A custom internal tool built to automate B2B sales workflows for Staffli. Staffli is a business that creates and sells coloring books for children. This application handles deep lead research using AI, manages image generation (PDFs/Images) via cloud storage, and interacts directly with One.com IMAP servers to generate email drafts. The PDFs created using this tool can be uploaded to a print provider for creating the final product and sent to customers.

## ⚡ Features

### 1. 📧 Email Draft Automation (One.com Integration)

* **Direct IMAP Injection:** Connects to One.com (`imap.one.com`) to append emails directly to the `Drafts` folder.
* **Templates & Free-text:** Supports structured templates or standard free-text entry, including a default outreach template that inserts the recipient name.
* **Draft + Send:** Create drafts for review or append a finalized message to the IMAP `Sent` mailbox.
* **Rich Formatting:** HTML templates support bold text and links (with plain-text fallback).
* **Sent Mail Tracking:** robust lookup in `Sent`, `INBOX.Sent`, etc., to show outreach history per lead.

### 2. 🕵️‍♂️ AI Deep Research Agent

* **Autonomous Research:** Uses **Tavily API** to search the live web for organizations and specific roles (e.g., "Marketing Managers at Construction firms in Sweden").
* **Lead Management:** AI parses results into clean JSON. Users can add comments and store notes on leads in the database.
* **CSV Import:** Upload CSVs to add new leads and enrich existing records without creating duplicates.

### 3. 📂 Cloud Asset Management

* **Off-Device Storage:** Generates Images and PDFs in the browser.
* **Supabase Storage:** Uploads assets directly to Supabase buckets (`files`), ensuring no files clutter the local machine. Uses Signed URLs for secure access.

### 4. 🎨 Coloring Book Builder

* **Organization-first workflow:** Create books tied to a lead company or a custom organization name.
* **Theme + Style prompts:** 
    * **Theme prompt:** Provide a starter instruction to auto-generate 24 cohesive prompts.
    * **Style prompt (Global):** Set a global style that is automatically appended to every individual page's prompt for visual consistency.
* **Version Management:** Regenerate specific pages to create multiple attempts and delete unwanted versions directly from the UI.
* **AI Image Gen:** Uses Google **Imagen 4 (Fast)** models for high-speed, specialized coloring book art.
* **Drag-and-drop ordering:** Reorder pages before export.
* **PDF export:** Consolidate selected versions into a square PDF and store it in Supabase for download.


---

## 🛠️ Tech Stack

* **Framework:** [Next.js 14+](https://nextjs.org) (App Router)
* **Database & Storage:** [Supabase](https://supabase.com) (Postgres + Storage with Signed URLs)
* **AI & Search:** [Gemini API](https://ai.google.dev/gemini-api/docs) (Logic, Imagen 4 for images) + [Tavily API](https://tavily.com) (Live Web Search)
* **Email Backend:** `imap-simple` (IMAP Connection) + `mailcomposer` (MIME generation)
* **PDF Generation:** `jspdf` / `html2canvas`

---

## ✅ Local Requirements

You need the Postgres CLI (`psql`) installed to apply/verify database migrations.

### macOS

```bash
brew install libpq
echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

---

## 🚀 Getting Started

### 1. Environment Setup

Rename `.env.example` to `.env.local` and add the following keys. **This is critical for the app to function.**

```bash
# SUPABASE (Database & Storage)
NEXT_PUBLIC_SUPABASE_PROJECT_URL=your_supabase_project_url
SUPABASE_URL=your_supabase_postgres_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
SUPABASE_SECRET_KEY=your_supabase_secret_key

# ONE.COM IMAP SETTINGS (For creating Drafts)
IMAP_USER=your_email@yourdomain.com
IMAP_PASSWORD=your_email_password
IMAP_HOST=imap.one.com
IMAP_PORT=993
IMAP_DRAFTS_MAILBOX=INBOX.Drafts
IMAP_SENT_MAILBOX=INBOX.Sent

# OPTIONAL: MOCK MODE (Local preview without Supabase/IMAP)
MOCK_MODE=true
NEXT_PUBLIC_MOCK_MODE=true

# AI SERVICES
GEMINI_API_KEY=...
OPENAI_API_KEY=...
TAVILY_API_KEY=tvly-...

```

When mock mode is enabled, the app reads sample leads from `leads.csv`, stores CSV imports in-memory, and simulates draft/send actions without calling Supabase or IMAP.

### 2. Installation

```bash
npm install
# Installs dependencies including:
# @supabase/supabase-js @tavily/core @google/genai imap-simple mailcomposer jspdf

```

### 3. Run Locally

```bash
npm run dev

```

Open [http://localhost:3000](https://www.google.com/search?q=http://localhost:3000) to view the dashboard.

---

## 🗄️ Database & Storage Setup (Supabase)

1. **Storage:** Create a new bucket named `files`. It can be **private** (default) or public; the app generates Signed URLs for secure access.
2. **Database:** Run the migrations in `supabase/migrations/` to keep the `leads` table aligned with the app.

### Leads table notes

The app inserts leads without duplicating existing records:
- Primary match is by email (case-insensitive).
- Fallback match is by name + company.

Current expected columns include:
`name`, `role`, `company`, `email`, `linkedin_url`, `relevance_score`, `notes`, `phone`, `summary`, `status`, `replied`.

### Apply/Verify DB Migrations

These commands load `.env.local` automatically (requires `SUPABASE_URL`):

```bash
npm run db:apply -- supabase/migrations/20250112_add_leads_email.sql
npm run db:apply -- supabase/migrations/20250112_add_leads_phone.sql
npm run db:apply -- supabase/migrations/20250112_add_leads_summary.sql
npm run db:apply -- supabase/migrations/20260116_add_coloring_books.sql
npm run db:apply -- supabase/migrations/20260119_refine_coloring_books.sql

npm run db:verify -- leads email phone summary
npm run db:verify -- coloring_books theme_prompt style_prompt

```

---

## 📦 Deployment

This project is optimized for [Vercel](https://vercel.com).

1. Push code to GitHub.
2. Import project in Vercel.
3. **Important:** Paste all variables from `.env.local` into the Vercel Environment Variables settings.
4. Deploy.

---

## Possible future improvements

- 
