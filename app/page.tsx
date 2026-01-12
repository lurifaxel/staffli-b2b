"use client";

import { useState } from "react";

type LeadSource = {
  title: string;
  url: string;
};

type Lead = {
  name: string;
  role: string;
  company: string;
  location?: string;
  summary: string;
  sources: LeadSource[];
};

type ResearchResponse = {
  query: string;
  notes: string;
  leads: Lead[];
  sources: LeadSource[];
  stored: boolean;
  dbError?: string;
};

export default function Home() {
  const [query, setQuery] = useState(
    "Merchandising managers för fotbollsklubbar i Sverige"
  );
  const [maxResults, setMaxResults] = useState(8);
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
    <div className="relative min-h-screen overflow-hidden bg-[#f6f2ea] text-[#1b1b1b]">
      <div className="pointer-events-none absolute -top-24 left-[-20%] h-80 w-80 rounded-full bg-[#f4c1a1] opacity-60 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-[-10%] right-[-15%] h-96 w-96 rounded-full bg-[#8ab7c8] opacity-50 blur-[140px]" />

      <main className="relative mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-16 sm:px-10">
        <header className="flex flex-col gap-5">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#c9b8a6] bg-white/70 px-4 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-[#6a4d3b]">
            AI Deep Research Agent
          </span>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">
            Targeted sales research in minutes, with structured leads you can
            act on.
          </h1>
          <p className="max-w-2xl text-base leading-7 text-[#4c3f36] sm:text-lg">
            Ask for a market segment, persona, or region. The agent pulls live
            sources, filters for relevance, and returns a concise, sales-ready
            list.
          </p>
        </header>

        <section className="grid gap-6 rounded-3xl border border-[#e4d6c6] bg-white/80 p-6 shadow-[0_20px_60px_-40px_rgba(30,20,10,0.5)] backdrop-blur sm:p-8">
          <form className="grid gap-4" onSubmit={handleSubmit}>
            <label className="text-sm font-semibold uppercase tracking-[0.2em] text-[#6a4d3b]">
              Research prompt
            </label>
            <textarea
              className="min-h-[120px] w-full resize-none rounded-2xl border border-[#d7c7b6] bg-white px-5 py-4 text-base leading-7 text-[#1b1b1b] outline-none transition focus:border-[#9b7a62] focus:ring-2 focus:ring-[#f1d2bb]"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Example: Heads of HR at logistics startups in Berlin"
            />
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-[#5b4a3f]">
                  Max sources
                </span>
                <select
                  className="rounded-full border border-[#d7c7b6] bg-white px-3 py-2 text-sm font-semibold text-[#1b1b1b] outline-none"
                  value={maxResults}
                  onChange={(event) =>
                    setMaxResults(Number(event.target.value))
                  }
                >
                  {[4, 6, 8, 10, 12].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-3 rounded-full bg-[#1b1b1b] px-6 py-3 text-sm font-semibold uppercase tracking-[0.2em] text-white transition hover:translate-y-[-1px] hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Researching..." : "Run research"}
              </button>
            </div>
          </form>

          {error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          ) : null}
        </section>

        <section className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">Leads</h2>
            {response ? (
              <span className="rounded-full bg-[#f7e7d8] px-4 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-[#6a4d3b]">
                {response.stored
                  ? "Stored in Supabase"
                  : response.dbError
                    ? "Storage failed"
                    : "Not stored"}
              </span>
            ) : null}
          </div>

          {!response && !loading ? (
            <div className="rounded-2xl border border-dashed border-[#d7c7b6] bg-white/60 px-6 py-8 text-sm text-[#5b4a3f]">
              Run a prompt to see curated leads and a short research summary.
            </div>
          ) : null}

          {response?.dbError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-sm text-red-700">
              Storage failed: {response.dbError}
            </div>
          ) : null}

          {response?.notes ? (
            <div className="rounded-2xl border border-[#e4d6c6] bg-white/70 px-6 py-5 text-sm leading-7 text-[#4c3f36]">
              {response.notes}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            {response?.leads?.map((lead, index) => (
              <div
                key={`${lead.company}-${index}`}
                className="flex h-full flex-col gap-3 rounded-2xl border border-[#e4d6c6] bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#6a4d3b]">
                      {lead.role}
                    </p>
                    <h3 className="text-lg font-semibold">{lead.company}</h3>
                  </div>
                  <span className="rounded-full bg-[#f7e7d8] px-3 py-1 text-xs font-semibold text-[#6a4d3b]">
                    {lead.location || "Location TBD"}
                  </span>
                </div>
                <p className="text-sm text-[#4c3f36]">{lead.summary}</p>
                <div className="mt-auto flex flex-col gap-1 text-xs text-[#6a4d3b]">
                  <span className="font-semibold uppercase tracking-[0.2em]">
                    Sources
                  </span>
                  {lead.sources?.length ? (
                    lead.sources.map((source) => (
                      <a
                        key={source.url}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-[#4c3f36] underline decoration-[#c9b8a6] underline-offset-4 transition hover:text-[#1b1b1b]"
                      >
                        {source.title}
                      </a>
                    ))
                  ) : (
                    <span className="text-[#8a7566]">No sources found.</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
