"use client";

import { useEffect, useState } from "react";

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

export default function Home() {
  const [query, setQuery] = useState(
    "Merchandising managers för fotbollsklubbar i Sverige"
  );
  const [maxResults, setMaxResults] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<ResearchResponse | null>(null);
  const [existingLeads, setExistingLeads] = useState<Lead[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [existingError, setExistingError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);
  const [draftLeadId, setDraftLeadId] = useState<number | null>(null);

  const loadExistingLeads = async () => {
    setLoadingExisting(true);
    setExistingError(null);
    try {
      const res = await fetch("/api/leads");
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load leads.");
      }
      setExistingLeads(payload?.leads || []);
    } catch (err) {
      setExistingError(err instanceof Error ? err.message : "Load failed.");
    } finally {
      setLoadingExisting(false);
    }
  };

  useEffect(() => {
    void loadExistingLeads();
  }, []);

  const handleCsvImport = async (file: File | null) => {
    if (!file) {
      return;
    }
    setImporting(true);
    setImportStatus(null);
    try {
      const csvText = await file.text();
      const res = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to import leads.");
      }
      setImportStatus(
        `Imported ${payload.inserted} new, updated ${payload.updated}, skipped ${payload.skipped}.`
      );
      await loadExistingLeads();
    } catch (err) {
      setImportStatus(
        err instanceof Error ? err.message : "CSV import failed."
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDraft = async (leadId?: number) => {
    if (!leadId) {
      return;
    }
    setDraftLeadId(leadId);
    setDraftStatus(null);
    try {
      const res = await fetch("/api/email-drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to create draft.");
      }
      setDraftStatus(`Draft created for ${payload.recipient}.`);
    } catch (err) {
      setDraftStatus(err instanceof Error ? err.message : "Draft failed.");
    } finally {
      setDraftLeadId(null);
    }
  };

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
      await loadExistingLeads();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Staffli B2B</h1>
          <span className="text-xs text-slate-500">Internal tool</span>
        </header>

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
              Sources: {response.resultCount} • Raw leads:{" "}
              {response.rawLeadCount} • With email: {response.emailLeadCount} •
              Tavily: {response.responseTimeMs}ms
            </div>
          ) : null}
        </section>

        <section className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
                Existing leads
              </h2>
              <button
                type="button"
                onClick={loadExistingLeads}
                className="text-xs text-slate-500 hover:text-slate-700"
              >
                Refresh
              </button>
            </div>
            <div className="mt-4 rounded border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <div className="font-semibold text-slate-700">
                Import leads from CSV
              </div>
              <p className="mt-1">
                CSV headers supported: name, email, role, company, location,
                phone, summary, notes, linkedin_url.
              </p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(event) =>
                    void handleCsvImport(event.target.files?.[0] ?? null)
                  }
                  disabled={importing}
                />
                {importing ? "Importing..." : "Choose CSV"}
              </label>
              {importStatus ? (
                <p className="mt-2 text-xs text-slate-500">{importStatus}</p>
              ) : null}
            </div>
            {loadingExisting ? (
              <p className="mt-3 text-sm text-slate-500">Loading...</p>
            ) : null}
            {existingError ? (
              <p className="mt-3 text-sm text-red-600">{existingError}</p>
            ) : null}
            {!loadingExisting && !existingLeads.length ? (
              <p className="mt-3 text-sm text-slate-500">No leads yet.</p>
            ) : null}
            <div className="mt-4 grid gap-3">
              {existingLeads.map((lead, index) => (
                <div
                  key={`${lead.company}-${lead.email}-${index}`}
                  className="rounded border border-slate-200 px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">
                      {lead.name || "Unknown"}
                    </div>
                    <div className="text-xs text-slate-500">
                      {lead.status || "new"}
                    </div>
                  </div>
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
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDraft(lead.id)}
                      disabled={!lead.email || draftLeadId === lead.id}
                      className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 disabled:opacity-50"
                    >
                      {draftLeadId === lead.id
                        ? "Creating draft..."
                        : "Create email draft"}
                    </button>
                    {lead.email ? null : (
                      <span className="text-xs text-slate-400">
                        Email required
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {draftStatus ? (
              <p className="mt-3 text-xs text-slate-500">{draftStatus}</p>
            ) : null}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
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
                  <div className="font-medium">
                    {lead.name || "Unknown"}
                  </div>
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
          </div>
        </section>
      </main>
    </div>
  );
}
