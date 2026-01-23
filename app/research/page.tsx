"use client";

import Link from "next/link";
import { useState } from "react";

type LeadSource = {
  title: string;
  url: string;
};

type Lead = {
  id?: number;
  name: string;
  role: string;
  company: string;
  location?: string;
  email?: string;
  linkedinUrl?: string;
  relevanceScore?: number | null;
  notes?: string;
  phone?: string;
  summary: string;
  sources: LeadSource[];
  status?: string;
};

type ResearchResponse = {
  query: string;
  notes: string;
  leads: Lead[];
  sources: LeadSource[];
  stored: boolean;
  inserted: number;
  resultCount: number;
  rawLeadCount: number;
  emailLeadCount: number;
  responseTimeMs: number;
  dbError?: string;
};

export default function ResearchPage() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  const [query, setQuery] = useState(
    "Merchandising managers för fotbollsklubbar i Sverige"
  );
  const [maxResults, setMaxResults] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<ResearchResponse | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setResponse(null);

    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          maxResults,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Request failed.");
      }

      setResponse(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Research</h1>
            <p className="text-xs text-slate-500">Staffli B2B</p>
          </div>
          <nav className="flex items-center gap-3 text-sm text-slate-600">
            <Link className="hover:text-slate-900" href="/">
              Home
            </Link>
            <Link className="hover:text-slate-900" href="/leads">
              Leads
            </Link>
            <Link className="font-medium text-slate-900" href="/research">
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

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <form className="grid gap-4" onSubmit={handleSubmit}>
            <div className="flex items-center justify-between gap-4">
              <label className="text-sm font-medium text-slate-700">
                Research prompt
              </label>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <span>Max sources</span>
                <select
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                  value={maxResults}
                  onChange={(event) =>
                    setMaxResults(Number(event.target.value))
                  }
                >
                  {[1, 2, 4, 6, 8, 10, 12].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <textarea
              className="min-h-[120px] w-full resize-none rounded border border-slate-300 bg-white px-3 py-2 text-sm leading-6"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Example: Heads of HR at logistics startups in Berlin"
            />
            <div className="flex items-center justify-between">
              <button
                type="submit"
                disabled={loading}
                className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {loading ? "Researching..." : "Run research"}
              </button>
              {response ? (
                <span className="text-xs text-slate-500">
                  {response.dbError
                    ? "Storage failed"
                    : response.inserted > 0
                      ? `${response.inserted} new lead(s) stored`
                      : "No new leads stored"}
                </span>
              ) : null}
            </div>
          </form>

          {error ? (
            <div className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}
          {response?.dbError ? (
            <div className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              Storage failed: {response.dbError}
            </div>
          ) : null}
          {response ? (
            <div className="mt-3 text-xs text-slate-500">
              Sources: {response.resultCount} • Raw leads: {response.rawLeadCount} •
              With email: {response.emailLeadCount} • Tavily: {response.responseTimeMs}ms
            </div>
          ) : null}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
            Latest research
          </h2>
          {!response && !loading ? (
            <p className="mt-3 text-sm text-slate-500">
              Run a prompt to see results.
            </p>
          ) : null}
          {response?.notes ? (
            <p className="mt-3 text-sm text-slate-600">{response.notes}</p>
          ) : null}
          <div className="mt-4 grid gap-3">
            {response?.emailLeadCount === 0 ? (
              <p className="text-sm text-slate-500">
                No email leads found. Try increasing max sources.
              </p>
            ) : null}
            {response?.leads?.map((lead, index) => (
              <div
                key={`${lead.company}-${lead.email}-${index}`}
                className="rounded border border-slate-200 px-3 py-2 text-sm"
              >
                <div className="font-medium">{lead.name || "Unknown"}</div>
                <div className="text-xs text-slate-600">
                  {lead.role || "Role TBD"} • {lead.company || "Company TBD"}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {lead.email || "Email TBD"} • {lead.phone || "Phone TBD"}
                </div>
                {lead.summary ? (
                  <div className="mt-2 text-xs text-slate-500">
                    {lead.summary}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
