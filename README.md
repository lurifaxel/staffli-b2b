# Staffli B2B tool

A custom internal tool for Staffli, a business that creates and sells coloring books for children. It brings lead research, outreach preparation, and custom coloring-book creation into one workflow.

## How it works

Users import or research leads, review organization context, and prepare email drafts through
One.com IMAP. They can also create a coloring book for an organization by generating page
prompts and image versions, arranging selected pages, and exporting a PDF. Supabase stores
lead and book records and generated assets; AI and web-search providers supply research and
image-generation features. The exported PDFs are intended for print-provider workflows.

## ⚡ Features

### 1. 📧 Email Draft Automation (One.com Integration)

* **Direct IMAP Injection:** Connects to One.com (`imap.one.com`) to append emails directly to the `Drafts` folder.
* **Templates & Free-text:** Supports structured templates or standard free-text entry, including a default outreach template that inserts the recipient name.
* **Draft + Send:** Create drafts for review or append a finalized message to the IMAP `Sent` mailbox.
* **Rich Formatting:** HTML templates support bold text and links (with plain-text fallback).
* **Sent Mail Tracking:** robust lookup in `Sent`, `INBOX.Sent`, etc., to show outreach history per lead.
* **Reply Tracking:** inbound reply detection from `INBOX` to keep each lead's `replied` status accurate.

### 2. 🕵️‍♂️ AI Deep Research Agent

* **Autonomous Research:** Uses **Tavily API** to search the live web for organizations and specific roles (e.g., "Marketing Managers at Construction firms in Sweden").
* **Lead Management:** AI parses results into clean JSON. Users can add comments and store notes on leads in the database.
* **Organization Insights:** Save club descriptions, fanbase-size comparisons, and fan motif notes tied to lead companies.
* **CSV Import:** Upload CSVs to add new leads and enrich existing records without creating duplicates.
* **Lead image attempts:** In the lead email composer you can write a custom image prompt, generate multiple attempts, switch between attempts, and delete attempts you do not want to keep.

### 3. 📂 Cloud Asset Management

* **Off-Device Storage:** Generates Images and PDFs in the browser.
* **Supabase Storage:** Uploads assets directly to Supabase buckets (`files`), ensuring no files clutter the local machine. Uses Signed URLs for secure access.

### 4. 🎨 Coloring Book Builder

* **Organization-first workflow:** Create books tied to a lead company or a custom organization name.
* **Theme + Style prompts:** 
    * **Theme prompt:** Provide a starter instruction to auto-generate 24 cohesive prompts.
    * **Style prompt (Global):** Set a global style that is automatically appended to every individual page's prompt for visual consistency.
* **Version Management:** Regenerate specific pages to create multiple attempts and delete unwanted versions directly from the UI.
* **AI Image Gen:** Uses Google **Imagen 4** models for specialized coloring book art.
* **Drag-and-drop ordering:** Reorder pages before export.
* **Page framing:** Coloring-book page images are rendered with a black border in the editor, previews, exported PDFs, and preview PDFs.
* **PDF export:** Consolidate selected versions into a square PDF and store it in Supabase for download.
* **Stored reference board:** Save the book first, then add uploaded or URL-based references. They are ingested into Supabase Storage and can be reused as `Image 1` or `Image 2` during edits.
* **💡 Multimodal Image Editing:** When editing with a reference image, use these patterns:
    * **Style Transfer:** "Använd den konstnärliga stilen från **Image 2** på hela **Image 1**."
    * **Feature Extraction:** "Ge karaktären i **Image 1** exakt samma kläder som personen i **Image 2**."
    * **Consistency:** "Se till att ansiktet och håret i **Image 1** matchar karaktären i **Image 2**."
    * *(Note: **Image 1** is the base subject, **Image 2** is the style/reference guide).*


---

## 🛠️ Tech Stack

* **Framework:** [Next.js 14+](https://nextjs.org) (App Router)
* **Database & Storage:** [Supabase](https://supabase.com) (Postgres + Storage with Signed URLs)
* **AI & Search:** [Gemini API](https://ai.google.dev/gemini-api/docs) (Logic, Imagen 4 for images) + [Tavily API](https://tavily.com) (Live Web Search)
* **Email Backend:** `imap-simple` (IMAP Connection) + `mailcomposer` (MIME generation)
* **PDF Generation:** `jspdf` / `html2canvas`
* **E2E Testing:** `@playwright/test` (Chromium smoke coverage in mock mode)

---

## ✅ Local Requirements

You need the Postgres CLI (`psql`) installed to apply/verify database migrations.

### macOS

```bash
brew install libpq
echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

### Google Cloud CLI (gcloud)
Needed for Managing Google Cloud projects and credentials.

```bash
# Using Homebrew
brew install --cask google-cloud-sdk 

# Initialize gcloud
# This will open a browser to log you in
gcloud init
```

---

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
AUTH_WHITELIST=axel.norell@gmail.com

# ONE.COM IMAP SETTINGS (For creating Drafts)
IMAP_USER=your_email@yourdomain.com
IMAP_PASSWORD=your_email_password
IMAP_HOST=imap.one.com
IMAP_PORT=993
IMAP_DRAFTS_MAILBOX=INBOX.Drafts
IMAP_SENT_MAILBOX=INBOX.Sent
IMAP_INBOX_MAILBOX=INBOX

# OPTIONAL: MOCK MODE (Local preview without Supabase/IMAP)
MOCK_MODE=true
NEXT_PUBLIC_MOCK_MODE=true

# AI SERVICES
GEMINI_API_KEY=...
OPENAI_API_KEY=...
TAVILY_API_KEY=tvly-...

# CLOUDPRINTER PRICE LOOKUP (server-side only, optional)
CLOUDPRINTER_API_KEY=...
# Optional override. The default matches Textbook PB S200 mm S BW TNR.
# CLOUDPRINTER_PRICE_LOOKUP_TEMPLATE='...'
# Optional shipping level override. Defaults to cp_ground.
# CLOUDPRINTER_SHIPPING_LEVEL=cp_fast

# AUTH
BYPASS_AUTH=true # Set to true to skip Google Sign-in and email check
```

When mock mode is enabled, the app reads sample leads from `leads.csv`, stores CSV imports in-memory, and simulates draft/send actions without calling Supabase or IMAP.

Lead CSVs are excluded from Git. Mock mode needs a local `leads.csv`; the repository does not provide sample records.

### 2. Installation

```bash
npm install
# Installs dependencies including:
# @supabase/supabase-js @tavily/core @google/genai imap-simple mailcomposer jspdf @playwright/test

```

### 3. Run Locally

```bash
npm run dev

```

Open [http://localhost:3000](https://www.google.com/search?q=http://localhost:3000) to view the dashboard.

### 4. Testing

This repo currently uses Playwright for end-to-end smoke testing.

The current suite:
- runs the app in production mode
- uses local mock data
- bypasses auth
- simulates external integrations so it does not need Supabase, IMAP, Tavily, or Gemini keys

Install the browser once:

```bash
npm run test:e2e:install
```

Run the suite:

```bash
npm run test:e2e
```

CloudPrinter price lookup:

```bash
npm run cloudprinter:prices
```

The script checks quantities 50, 100, 250, 500, and 1000. It reads the API key only server-side from the ignored `.env.local` file. It never prints the key. The default matches Textbook PB S200 mm S BW TNR: 100gsm Offset, 250ECB cover, matte finish, and 24 pages. Set `CLOUDPRINTER_SHIPPING_LEVEL=cp_fast` when that is the available route. CloudPrinter's `price` includes product fees and VAT, but excludes shipping. The commercial cost therefore uses product price minus product VAT, plus shipping price minus shipping VAT. The table's MAIF prices are ex VAT. Run the calculation tests with `npm run test:cloudprinter`.

Run it headed:

```bash
npm run test:e2e:headed
```

Current test coverage includes:
- route navigation smoke coverage
- lead email draft and send flow in mock mode
- organization research refresh flow in mock mode
- coloring-book prompt generation and save flow in mock mode

Database safety rule:
- Tests must never modify, overwrite, or delete database data that was not created by that specific test run.
- If a test needs database records, it must create its own isolated test data first.
- A test may only clean up records that it created itself.
- Reusing, mutating, or deleting shared dev, staging, or production-like records is forbidden.
- Prefer mock mode whenever the behavior under test does not require a real database.

If you add tests that use a real database:
- Use unique test-owned identifiers so records can be traced to the test that created them.
- Keep setup and cleanup scoped to those test-owned records only.
- Fail the test rather than falling back to broad deletes or broad updates.

See [tests/e2e/README.md](/Users/axel/Dev/staffli-b2b/tests/e2e/README.md) for the Playwright testing guide and conventions.

---

## 🗄️ Database & Storage Setup (Supabase)

### Auth setup (Google)

This app uses Supabase Auth with Google OAuth. To set this up:

#### 1. Select or Create a Google Cloud Project
If you already have a project (e.g., `staffli-b2b`), set it as the active project:

```bash
# Set existing project
gcloud config set project staffli-b2b
```

Otherwise, create a new one:

```bash
# Create a new project
gcloud projects create staffli-b2b --name="Staffli B2B"
gcloud config set project staffli-b2b
```

#### 2. Configure OAuth Consent Screen
Go to [APIs & Services > OAuth consent screen](https://console.cloud.google.com/apis/credentials/consent) in the Google Cloud Console:
- User Type: **External** (if you want to use non-workspace accounts) or **Internal** (recommended for Staffli employees).
- App name: **Staffli B2B**.
- Developer contact info: Your email.

#### 3. Create OAuth 2.0 Client IDs
1. Navigate to [APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials).
2. Click **Create Credentials** > **OAuth client ID**.
3. Application type: **Web application**.
4. Name: **Staffli B2B Web Client**.
5. **Authorized redirect URIs**: 
   - Add `https://uewmxxfukguyzpwgwcyt.supabase.co/auth/v1/callback` (get your specific URL from Supabase Auth > Providers > Google).
6. Click **Create** and copy the **Client ID** and **Client Secret**.

#### 4. Enable Google Provider in Supabase
1. Go to the [Supabase Dashboard](https://supabase.com/dashboard).
2. Authentication > Providers > Google.
3. Toggle to **Enabled**.
4. Paste the **Client ID** and **Client Secret** you just created.
5. Save.

#### 5. Configure Redirect URLs (CRITICAL for Deployment)
To prevent the app from redirecting back to `localhost:3000` after log-in on Vercel:
1. Go to **Authentication > URL Configuration**.
2. **Site URL**: Change this to your production URL (e.g., `https://staffli-b2b.vercel.app`).
3. **Redirect URLs**: Add your production and preview URLs:
   - `https://staffli-b2b.vercel.app/**`
   - `http://localhost:3000/**` (keep this for local dev)

#### 6. Local Setup
Ensure `AUTH_WHITELIST` in `.env.local` contains the approved email addresses.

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
npm run db:apply -- supabase/migrations/20260211_add_organizations.sql
npm run db:apply -- supabase/migrations/20260307_add_organizations_fanbase_comparison.sql
npm run db:apply -- supabase/migrations/20260309_add_coloring_book_references.sql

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

### 🤖 Autonomous Agent Proposals

To enable the app to perform research, generate images, and draft emails in the background (without you keeping the tab open), we need an asynchronous "worker" system. Since this is a serverless Next.js app, we cannot just run a background loop in the standard API routes.

Here are two proposed architectures:

#### Proposal A: The "Workflow Engine" Approach (Recommended)
**Using [Inngest](https://www.inngest.com) or [Trigger.dev](https://trigger.dev)**

These tools are designed specifically for Next.js to handle long-running, multi-step AI workflows.

*   **How it works:**
    1.  We define a "Workflow" function (e.g., `processPendingLead`) in your code.
    2.  This function has steps: `step.run("Research", ...)` -> `step.run("Generate Image", ...)` -> `step.run("Draft Email", ...)`.
    3.  We set up a Trigger (e.g., typical Cron `0 9 * * *` or event-based `lead.created`).
    4.  The external service (Inngest/Trigger) wakes up your Next.js API route to run each step, handling timeouts, retries, and state automatically.
*   **Pros:**
    *   **Resilient:** specific steps (like unreliable AI calls) retry automatically without restarting the whole job.
    *   **No Timeouts:** Can run workflows that take minutes or hours (impossible in standard Vercel functions).
    *   **Free Tier:** Generous free tiers for individual developer usage.
*   **Implementation Effort:** Medium. Requires installing an SDK and adding an API route.

#### Proposal B: The "Database Cron" Approach
**Using Vercel Cron + Supabase Status**

*   **How it works:**
    1.  Add a `status` column to the `leads` table (e.g., `PENDING_RESEARCH`, `READY_FOR_DRAFT`, `COMPLETED`).
    2.  Create a standard Next.js API Route `/api/cron/process-leads`.
    3.  Configure `vercel.json` to hit this route every 10-60 minutes.
    4.  When hit, the route:
        *   Fetches **one** unprocessed lead.
        *   Runs the research/image/draft logic.
        *   Updates the lead status.
    5.  If the request takes too long (>10s on Vercel Hobby), it might time out.
*   **Pros:**
    *   **Zero new vendors:** Uses existing Vercel and Supabase infrastructure.
    *   **Simple:** Just a standard API route.
*   **Cons:**
    *   **Fragile:** If the AI is slow, the function times out and the job fails.
    *   **Harder to debug:** If it fails in the middle of a step (e.g., after image gen but before save), you might end up with orphan files.

#### Proposal C: The "Serverless Cloud" Approach
**Using [Modal](https://modal.com)**

Since you have experience with Modal, this is a very strong option, especially if you want to run heavy Python-based AI models or keep the heavy lifting completely out of the Next.js/Vercel serverless lifecycle.

*   **How it works:**
    1.  You write a Modal script (Python or Node) that defines functions for `research_lead`, `generate_image`, etc.
    2.  You deploy this to Modal.
    3.  **Triggering:**
        *   **Option 1 (API):** Next.js calls a Modal web endpoint via `fetch()` to start a job.
        *   **Option 2 (Cron):** Modal has its own built-in Cron scheduler (e.g., `@app.function(schedule=modal.Cron("0 9 * * *"))`). This function wakes up, checks Supabase for pending leads, and processes them.
    4.  The Modal function runs the entire workflow (Tavily -> Gemini -> Image Gen) and updates Supabase directly.
*   **Pros:**
    *   **Extremely Powerful:** run arbitrary code (including Headless Browsers like Playwright for research that APIs can't reach).
    *   **No Timeouts:** Functions can run for 15 minutes or more.
    *   **Isolation:** Keeping the heavy "agent" logic separate from the "dashboard" UI logic is widely considered a best practice.
*   **Cons:**
    *   **Separate Codebase:** You likely need a folder (e.g., `/modal`) or a separate repo, potentially introducing Python if you prefer their Python SDK.
    *   **Complexity:** Managing a second deployment target.

### Suggestion for "Assistant" feel:
Regardless of the backend choice, you can add a simple "Chat/Command" interface (using Vercel AI SDK) that lets you type: *"Find 5 leads in the Swedish Construction industry"*—this would write rows to Supabase, which then triggers the background workflow (or calls the Modal endpoint).

## Copyright and use

Copyright © 2026 Axel Norell. All rights reserved. This repository is shared publicly for viewing and evaluation. No permission is granted to use, copy, modify, distribute, or create derivative works from its contents.
