"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DEFAULT_ORGANIZATION_PROMPT } from "@/app/lib/organizationResearch";

type LeadSource = {
  title: string;
  url: string;
};

type Organization = {
  name: string;
  description?: string | null;
  fanbaseComparison?: string | null;
  fanMotifs?: string | null;
  content?: string | null;
  sources?: LeadSource[];
  updatedAt?: string | null;
};

type OrganizationsResponse = {
  organizations: Organization[];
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

const MarkdownRenderer = ({ content }: { content: string }) => {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let currentList: string[] = [];
  let currentParagraph: string[] = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      elements.push(
        <p key={`p-${elements.length}`} className="text-slate-600 leading-relaxed">
          <FormattedText text={currentParagraph.join(" ")} />
        </p>
      );
      currentParagraph = [];
    }
  };

  const flushList = () => {
    if (currentList.length > 0) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="list-disc ml-4 space-y-1.5 marker:text-slate-400">
          {currentList.map((item, j) => (
            <li key={j} className="text-slate-600 leading-relaxed pl-1">
              <FormattedText text={item} />
            </li>
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      return;
    }

    if (trimmed.startsWith("#")) {
      flushParagraph();
      flushList();
      const level = (trimmed.match(/^#+/) || [""])[0].length;
      const text = trimmed.replace(/^#+\s*/, "");
      if (level === 1) {
        elements.push(<h1 key={i} className="text-lg font-bold text-slate-950 mt-10 first:mt-0 border-b-2 border-slate-200 pb-2">{text}</h1>);
      } else if (level === 2) {
        elements.push(<h2 key={i} className="text-base font-bold text-slate-900 mt-8 first:mt-0 border-b border-slate-100 pb-1">{text}</h2>);
      } else {
        elements.push(<h3 key={i} className="text-sm font-bold text-slate-800 mt-6 first:mt-0">{text}</h3>);
      }
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      flushParagraph();
      currentList.push(trimmed.replace(/^[-*]\s*/, ""));
    } else {
      flushList();
      currentParagraph.push(trimmed);
    }
  });

  flushParagraph();
  flushList();

  return <div className="space-y-4">{elements}</div>;
};

const FormattedText = ({ text }: { text: string }) => {
  // Regex to match [text](url) and **bold**
  const regex = /(\[.*?\]\(.*?\))|(\*\*.*?\*\*)/g;
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;

        // Link match
        const linkMatch = part.match(/\[(.*?)\]\((.*?)\)/);
        if (linkMatch) {
          return (
            <a
              key={i}
              href={linkMatch[2]}
              target="_blank"
              rel="noreferrer"
              className="text-slate-700 hover:text-slate-950 underline underline-offset-4 decoration-slate-300 hover:decoration-slate-400 font-medium transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              {linkMatch[1]}
            </a>
          );
        }

        // Bold match
        const boldMatch = part.match(/\*\*(.*?)\*\*/);
        if (boldMatch) {
          return <strong key={i} className="font-bold text-slate-900">{boldMatch[1]}</strong>;
        }

        return part;
      })}
    </>
  );
};

export default function OrganizationsPage() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchingOrg, setResearchingOrg] = useState<string | null>(null);
  const [savingOrgs, setSavingOrgs] = useState<Set<string>>(new Set());
  const [editingOrgName, setEditingOrgName] = useState<string | null>(null);

  // Load prompt from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem("organizationResearchPrompt");
    if (stored) {
      setPrompt(stored);
    } else {
      setPrompt(DEFAULT_ORGANIZATION_PROMPT);
    }
  }, []);

  // Save prompt to localStorage when it changes
  useEffect(() => {
    if (prompt) {
      localStorage.setItem("organizationResearchPrompt", prompt);
    }
  }, [prompt]);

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

  useEffect(() => {
    void loadOrganizations();
  }, []);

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
        body: JSON.stringify({ organization, prompt }),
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

  const updateOrganization = async (
    name: string,
    updates: Partial<
      Pick<Organization, "description" | "fanbaseComparison" | "fanMotifs" | "content">
    >
  ) => {
    setSavingOrgs((prev) => new Set(prev).add(name));
    try {
      const org = organizations.find((o) => o.name === name);
      if (!org) return;

      const nextOrg = { ...org, ...updates };

      const res = await fetch("/api/organizations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: nextOrg.description,
          fanbaseComparison: nextOrg.fanbaseComparison,
          fanMotifs: nextOrg.fanMotifs,
          content: nextOrg.content,
        }),
      });

      if (!res.ok) {
        const payload = await res.json();
        throw new Error(payload.error || "Update failed.");
      }

      setOrganizations((prev) =>
        prev.map((o) => (o.name === name ? { ...o, ...updates } : o))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSavingOrgs((prev: Set<string>) => {
        const next = new Set(prev);
        next.delete(name);
        return next;
      });
    }
  };

  // Debounced update for saving edits
  const [debouncedTimers, setDebouncedTimers] = useState<Record<string, NodeJS.Timeout>>({});

  const debouncedUpdate = (
    name: string,
    updates: Partial<
      Pick<Organization, "description" | "fanbaseComparison" | "fanMotifs" | "content">
    >
  ) => {
    // Immediate local state update for snappy UI
    setOrganizations((prev: Organization[]) =>
      prev.map((o: Organization) => (o.name === name ? { ...o, ...updates } : o))
    );

    // Clear existing timer for this organization
    if (debouncedTimers[name]) {
      clearTimeout(debouncedTimers[name]);
    }

    // Set new timer
    const timer = setTimeout(() => {
      void updateOrganization(name, updates);
      setDebouncedTimers((prev: Record<string, NodeJS.Timeout>) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }, 1000);

    setDebouncedTimers((prev) => ({ ...prev, [name]: timer }));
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
                organization. Changes are saved automatically to your browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPrompt(DEFAULT_ORGANIZATION_PROMPT)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Reset to default
            </button>
          </div>
          <textarea
            className="mt-4 min-h-[120px] w-full resize-none rounded border border-slate-300 bg-white px-3 py-2 text-sm leading-6"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Add your organization research prompt."
          />
          <p className="mt-2 text-xs text-slate-500">
            Tip: Use <span className="font-semibold">{"{{organization}}"}</span>{" "}
            to inject the organization name.
          </p>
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
                <div className="mt-4">
                  {editingOrgName === org.name ? (
                    <div className="space-y-2">
                      <textarea
                        autoFocus
                        className="w-full min-h-[300px] rounded border border-slate-300 bg-white px-3 py-2 text-xs font-mono leading-relaxed focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                        value={
                          org.content ||
                          `### Description\n${org.description || ""}\n\n### Fanbase Comparison\n${org.fanbaseComparison || ""}\n\n### Fan Motifs\n${org.fanMotifs || ""}\n\n### Sources\n${(org.sources || []).map(s => `- [${s.title}](${s.url})`).join("\n")}`
                        }
                        onChange={(e) =>
                          debouncedUpdate(org.name, {
                            content: e.target.value,
                          })
                        }
                        onBlur={() => setEditingOrgName(null)}
                        placeholder="Add research in markdown format..."
                      />
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] text-slate-400">
                          Markdown supported. Click outside to finish.
                        </p>
                        {savingOrgs.has(org.name) && (
                          <span className="text-[10px] text-slate-400">
                            Saving...
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setEditingOrgName(org.name)}
                      onKeyDown={(e) => e.key === "Enter" && setEditingOrgName(org.name)}
                      className="group cursor-text rounded-md border border-transparent hover:bg-slate-50 hover:border-slate-100 transition-colors p-2 -m-2"
                    >
                      <div className="max-w-none text-xs">
                        {org.content ? (
                          <MarkdownRenderer content={org.content} />
                        ) : (
                          <div className="space-y-4">
                            <div>
                              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Description:</div>
                              <div className="text-slate-600 leading-relaxed">{org.description || "No description yet."}</div>
                            </div>
                            <div>
                              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Fanbase Comparison:</div>
                              <div className="text-slate-600 leading-relaxed">{org.fanbaseComparison || "No fanbase comparison yet."}</div>
                            </div>
                            <div>
                              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Motifs:</div>
                              <div className="text-slate-600 leading-relaxed">{org.fanMotifs || "No motifs captured yet."}</div>
                            </div>
                            {org.sources && org.sources.length ? (
                              <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Sources:</div>
                                <ul className="list-disc pl-4 space-y-1">
                                  {org.sources.map((source) => (
                                    <li key={`${org.name}-${source.url}`} className="text-slate-600 leading-relaxed">
                                      <a
                                        className="text-slate-600 hover:text-slate-900 underline underline-offset-2"
                                        href={source.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {source.title}
                                      </a>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-[10px] text-slate-400 italic">Click to edit research</span>
                        {savingOrgs.has(org.name) && (
                          <span className="text-[10px] text-slate-400">Saving...</span>
                        )}
                      </div>
                    </div>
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
