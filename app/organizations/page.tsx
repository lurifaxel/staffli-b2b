"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type LeadSource = {
  title: string;
  url: string;
};

type Organization = {
  name: string;
  description?: string | null;
  fanMotifs?: string | null;
  sources?: LeadSource[];
  updatedAt?: string | null;
};

type OrganizationsResponse = {
  organizations: Organization[];
};

type PromptResponse = {
  prompt: string;
};

type ResearchResponse = {
  organization: Organization;
  responseTimeMs: number;
};

const formatDateTime = (value?: string | null) => {
  if (!value) {
    return "—";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
};

export default function OrganizationsPage() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [prompt, setPrompt] = useState("");
  const [lastSavedPrompt, setLastSavedPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [promptStatus, setPromptStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchingOrg, setResearchingOrg] = useState<string | null>(null);

  const loadOrganizations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/organizations");
      const payload = (await res.json()) as OrganizationsResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load organizations.");
      }
      setOrganizations(payload.organizations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed.");
    } finally {
      setLoading(false);
    }
  };

  const loadPrompt = async () => {
    setLoadingPrompt(true);
    try {
      const res = await fetch("/api/organizations/prompt");
      const payload = (await res.json()) as PromptResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load prompt.");
      }
      const loadedPrompt = payload.prompt || "";
      setPrompt(loadedPrompt);
      setLastSavedPrompt(loadedPrompt);
    } catch (err) {
      setPromptStatus(err instanceof Error ? err.message : "Load failed.");
    } finally {
      setLoadingPrompt(false);
    }
  };

  useEffect(() => {
    void loadOrganizations();
    void loadPrompt();
  }, []);

  const savePrompt = async (nextPrompt: string) => {
    setSavingPrompt(true);
    setPromptStatus(null);
    try {
      const res = await fetch("/api/organizations/prompt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: nextPrompt }),
      });
      const payload = (await res.json()) as PromptResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to save prompt.");
      }
      const savedPrompt = payload.prompt || nextPrompt;
      setPrompt(savedPrompt);
      setLastSavedPrompt(savedPrompt);
      setPromptStatus("Prompt saved.");
    } catch (err) {
      setPromptStatus(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSavingPrompt(false);
    }
  };

  useEffect(() => {
    if (loadingPrompt) {
      return;
    }
    const trimmed = prompt.trim();
    if (!trimmed || trimmed === lastSavedPrompt) {
      return;
    }
    const timeout = window.setTimeout(() => {
      void savePrompt(trimmed);
    }, 800);
    return () => window.clearTimeout(timeout);
  }, [prompt, lastSavedPrompt, loadingPrompt]);

  const handleResearch = async (organization: string) => {
    if (!organization.trim()) {
      return;
    }
    setResearchingOrg(organization);
    setResearchError(null);
    try {
      const res = await fetch("/api/organizations/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization }),
      });
      const payload = (await res.json()) as ResearchResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Research failed.");
      }
      setOrganizations((prev) => {
        const updated = payload.organization;
        const existingIndex = prev.findIndex(
          (item) => item.name.toLowerCase() === updated.name.toLowerCase()
        );
        if (existingIndex === -1) {
          return [...prev, updated].sort((a, b) =>
            a.name.localeCompare(b.name)
          );
        }
        const next = [...prev];
        next[existingIndex] = { ...next[existingIndex], ...updated };
        return next;
      });
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : "Research failed.");
    } finally {
      setResearchingOrg(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Organizations</h1>
            <p className="text-xs text-slate-500">Lead company research</p>
          </div>
          <nav className="flex items-center gap-3 text-sm text-slate-600">
            <Link className="hover:text-slate-900" href="/">
              Home
            </Link>
            <Link className="hover:text-slate-900" href="/leads">
              Leads
            </Link>
            <Link className="hover:text-slate-900" href="/research">
              Research
            </Link>
            <Link className="font-medium text-slate-900" href="/organizations">
              Organizations
            </Link>
            <Link className="hover:text-slate-900" href="/coloring-books">
              Coloring books
            </Link>
          </nav>
        </header>
        {mockModeEnabled ? (
          <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            Mock mode enabled — organizations will not sync to Supabase.
          </div>
        ) : null}

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-700">
                Organization research prompt
              </h2>
              <p className="text-xs text-slate-500">
                Customize the prompt used when researching each club or
                organization.
              </p>
            </div>
            <span className="text-xs text-slate-500">
              {savingPrompt ? "Saving..." : "Auto-saving"}
            </span>
          </div>
          <textarea
            className="mt-4 min-h-[120px] w-full resize-none rounded border border-slate-300 bg-white px-3 py-2 text-sm leading-6"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Add your organization research prompt."
            disabled={loadingPrompt}
          />
          <p className="mt-2 text-xs text-slate-500">
            Tip: Use <span className="font-semibold">{{"{{organization}}"}}</span>{" "}
            to inject the organization name.
          </p>
          {promptStatus ? (
            <p className="mt-2 text-xs text-slate-500">{promptStatus}</p>
          ) : null}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
              Organizations from leads
            </h2>
            <button
              type="button"
              onClick={loadOrganizations}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
              disabled={loading}
            >
              {loading ? "Refreshing..." : "Refresh list"}
            </button>
          </div>
          {error ? (
            <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}
          {researchError ? (
            <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {researchError}
            </div>
          ) : null}
          {!loading && organizations.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No organizations found yet. Import or research leads to populate
              this list.
            </p>
          ) : null}
          <div className="mt-4 grid gap-3">
            {organizations.map((org) => (
              <div
                key={org.name}
                className="rounded border border-slate-200 px-4 py-3 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-semibold text-slate-900">
                      {org.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Last researched: {formatDateTime(org.updatedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResearch(org.name)}
                    disabled={researchingOrg === org.name}
                    className="rounded border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 disabled:opacity-60"
                  >
                    {researchingOrg === org.name ? "Researching..." : "Run research"}
                  </button>
                </div>
                <div className="mt-3 space-y-2 text-xs text-slate-600">
                  <p>
                    <span className="font-semibold text-slate-700">
                      Description:
                    </span>{" "}
                    {org.description || "No description yet."}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-700">Motifs:</span>{" "}
                    {org.fanMotifs || "No motifs captured yet."}
                  </p>
                  {org.sources && org.sources.length ? (
                    <div>
                      <span className="font-semibold text-slate-700">
                        Sources:
                      </span>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {org.sources.map((source) => (
                          <li key={`${org.name}-${source.url}`}>
                            <a
                              className="text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {source.title}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
