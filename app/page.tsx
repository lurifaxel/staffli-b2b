import Link from "next/link";

export default function Home() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Staffli B2B</h1>
            <p className="text-xs text-slate-500">Internal tool</p>
          </div>
          <nav className="flex items-center gap-3 text-sm text-slate-600">
            <Link className="font-medium text-slate-900" href="/">
              Home
            </Link>
            <Link className="hover:text-slate-900" href="/leads">
              Leads
            </Link>
            <Link className="hover:text-slate-900" href="/research">
              Research
            </Link>
            <Link className="hover:text-slate-900" href="/organizations">
              Organizations
            </Link>
            <Link className="hover:text-slate-900" href="/coloring-books">
              Coloring books
            </Link>
          </nav>
        </header>
        {mockModeEnabled ? (
          <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            Mock mode enabled — using local CSV sample data and simulated email
            delivery.
          </div>
        ) : null}

        <section className="grid gap-4 md:grid-cols-2">
          <Link
            href="/leads"
            className="group rounded-lg border border-slate-200 bg-white p-6 transition hover:border-slate-300"
          >
            <h2 className="text-base font-semibold text-slate-900 group-hover:text-slate-700">
              Leads
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Sort, filter, and monitor outreach history for every lead.
            </p>
          </Link>
          <Link
            href="/research"
            className="group rounded-lg border border-slate-200 bg-white p-6 transition hover:border-slate-300"
          >
            <h2 className="text-base font-semibold text-slate-900 group-hover:text-slate-700">
              Research
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Run Tavily research prompts and store high-confidence leads.
            </p>
          </Link>
          <Link
            href="/organizations"
            className="group rounded-lg border border-slate-200 bg-white p-6 transition hover:border-slate-300"
          >
            <h2 className="text-base font-semibold text-slate-900 group-hover:text-slate-700">
              Organizations
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Capture club context and fan motifs for every lead company.
            </p>
          </Link>
          <Link
            href="/coloring-books"
            className="group rounded-lg border border-slate-200 bg-white p-6 transition hover:border-slate-300"
          >
            <h2 className="text-base font-semibold text-slate-900 group-hover:text-slate-700">
              Coloring books
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Generate 24-page coloring books with editable prompts and PDF
              export.
            </p>
          </Link>
        </section>
      </main>
    </div>
  );
}
