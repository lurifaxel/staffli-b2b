"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractLinkedInUrl } from "@/app/lib/linkedin";

type Lead = {
  id?: number;
  created_at?: string;
  name: string;
  role: string;
  company: string;
  location?: string | null;
  email?: string;
  linkedin_url?: string;

  relevance_score?: number | null;
  status?: string;
  notes?: string;
  phone?: string;
  summary?: string;
  replied?: boolean | null;
  sentEmails: string[];
};

type LeadsResponse = {
  leads: Lead[];
};

type SentActivityResponse = {
  activity?: Record<string, string[]>;
  sentEmailError?: string | null;
};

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

type OrganizationResearchResponse = {
  organization: Organization;
  responseTimeMs?: number;
};

type TemplateResponse = {
  subject: string;
  text: string;
  html: string;
};

type LeadImage = {
  id: number;
  lead_id: number;
  club_name: string;
  prompt: string;
  image_url: string;
  model: string;
  created_at: string;
};

type LeadImagesResponse = {
  image: LeadImage | null;
  images?: LeadImage[];
  error?: string;
};

type ImageProvider = "gemini" | "openai";

type SortKey =
  | "name"
  | "role"
  | "company"
  | "location"
  | "email"
  | "linkedin_url"
  | "phone"
  | "status"
  | "replied"
  | "relevance_score"
  | "created_at"
  | "summary"
  | "sentEmails";


type SortConfig = {
  key: SortKey;
  direction: "asc" | "desc";
};

const formatDateTime = (value?: string) => {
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

const normalizeOrganizationName = (value?: string | null) =>
  (value ?? "").trim().toLowerCase();

const getLatestSentAt = (lead: Lead) =>
  lead.sentEmails && lead.sentEmails.length
    ? lead.sentEmails[lead.sentEmails.length - 1]
    : null;

const sortValue = (lead: Lead, key: SortKey) => {
  switch (key) {
    case "created_at":
      return lead.created_at ? new Date(lead.created_at).getTime() : 0;
    case "relevance_score":
      return lead.relevance_score ?? -1;
    case "sentEmails": {
      const latest = getLatestSentAt(lead);
      return latest ? new Date(latest).getTime() : 0;
    }
    case "summary":
      return lead.summary?.toLowerCase() ?? "";
    case "replied":
      return lead.replied ? 1 : 0;
    default:
      return (lead[key as keyof Lead] ?? "").toString().toLowerCase();
  }
};


export default function LeadsPage() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  const leadImageToken = "{{LEAD_IMAGE}}";
  const [existingLeads, setExistingLeads] = useState<Lead[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [existingError, setExistingError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [sentEmailError, setSentEmailError] = useState<string | null>(null);
  const [loadingSentEmailActivity, setLoadingSentEmailActivity] = useState(false);
  const [organizationsByName, setOrganizationsByName] = useState<
    Record<string, Organization>
  >({});
  const [organizationLoadError, setOrganizationLoadError] = useState<string | null>(
    null
  );
  const [organizationResearchErrors, setOrganizationResearchErrors] = useState<
    Record<string, string>
  >({});
  const [organizationResearchStatuses, setOrganizationResearchStatuses] = useState<
    Record<string, string>
  >({});
  const [researchingOrganizations, setResearchingOrganizations] = useState<
    Record<string, boolean>
  >({});
  const [openOrganizationPeek, setOpenOrganizationPeek] = useState<string | null>(
    null
  );
  const sentActivityRequestRef = useRef(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerLead, setComposerLead] = useState<Lead | null>(null);
  const [composerStatus, setComposerStatus] = useState<string | null>(null);
  const [composerLoading, setComposerLoading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailHtml, setEmailHtml] = useState("");
  const [emailFormat, setEmailFormat] = useState<"text" | "html">("text");
  const [leadImage, setLeadImage] = useState<LeadImage | null>(null);
  const [leadImageAttempts, setLeadImageAttempts] = useState<LeadImage[]>([]);
  const [leadImagePrompt, setLeadImagePrompt] = useState("");
  const [loadingLeadImage, setLoadingLeadImage] = useState(false);
  const [generatingLeadImage, setGeneratingLeadImage] = useState(false);
  const [leadImageStatus, setLeadImageStatus] = useState<string | null>(null);
  const [leadImageProvider, setLeadImageProvider] = useState<ImageProvider>("gemini");
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: "created_at",
    direction: "desc",
  });

  const loadSentEmailActivity = useCallback(async (leads: Lead[]) => {
    const requestId = sentActivityRequestRef.current + 1;
    sentActivityRequestRef.current = requestId;

    const emails = Array.from(
      new Set(
        leads
          .map((lead) =>
            typeof lead.email === "string" ? lead.email.toLowerCase().trim() : ""
          )
          .filter((email) => email.length > 0)
      )
    );

    if (!emails.length) {
      setSentEmailError(null);
      setLoadingSentEmailActivity(false);
      return;
    }

    setLoadingSentEmailActivity(true);
    setSentEmailError(null);

    try {
      const res = await fetch("/api/leads/sent-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
      });
      const payload = (await res.json()) as SentActivityResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load sent email activity.");
      }
      if (sentActivityRequestRef.current !== requestId) {
        return;
      }

      const activity = payload.activity || {};
      setExistingLeads((prev) =>
        prev.map((lead) => {
          const email = lead.email?.toLowerCase().trim();
          if (!email) {
            return { ...lead, sentEmails: [] };
          }
          return {
            ...lead,
            sentEmails: activity[email] || [],
          };
        })
      );
      setSentEmailError(payload.sentEmailError ?? null);
    } catch (err) {
      if (sentActivityRequestRef.current === requestId) {
        setSentEmailError(
          err instanceof Error ? err.message : "Unable to load sent emails."
        );
      }
    } finally {
      if (sentActivityRequestRef.current === requestId) {
        setLoadingSentEmailActivity(false);
      }
    }
  }, []);

  const loadExistingLeads = useCallback(async () => {
    setLoadingExisting(true);
    setExistingError(null);
    setSentEmailError(null);
    setLoadingSentEmailActivity(false);
    try {
      const res = await fetch("/api/leads");
      const payload = (await res.json()) as LeadsResponse;
      if (!res.ok) {
        throw new Error(
          (payload as { error?: string })?.error || "Failed to load leads."
        );
      }
      const leads = payload?.leads || [];
      setExistingLeads(leads);
      if (!mockModeEnabled) {
        void loadSentEmailActivity(leads);
      }
    } catch (err) {
      setExistingError(err instanceof Error ? err.message : "Load failed.");
    } finally {
      setLoadingExisting(false);
    }
  }, [loadSentEmailActivity, mockModeEnabled]);

  const loadOrganizations = useCallback(async () => {
    setOrganizationLoadError(null);
    try {
      const res = await fetch("/api/organizations");
      const payload = (await res.json()) as OrganizationsResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load organizations.");
      }

      const lookup = (payload.organizations || []).reduce<Record<string, Organization>>(
        (acc, organization) => {
          const key = normalizeOrganizationName(organization.name);
          if (key) {
            acc[key] = organization;
          }
          return acc;
        },
        {}
      );

      setOrganizationsByName(lookup);
    } catch (err) {
      setOrganizationLoadError(
        err instanceof Error ? err.message : "Unable to load organization context."
      );
    }
  }, []);

  const runOrganizationResearch = useCallback(async (organizationName: string) => {
    const trimmed = organizationName.trim();
    if (!trimmed) {
      return;
    }

    const normalizedName = normalizeOrganizationName(trimmed);

    setOrganizationResearchErrors((prev) => {
      const next = { ...prev };
      delete next[normalizedName];
      return next;
    });
    setOrganizationResearchStatuses((prev) => {
      const next = { ...prev };
      delete next[normalizedName];
      return next;
    });
    setResearchingOrganizations((prev) => ({
      ...prev,
      [normalizedName]: true,
    }));

    try {
      const res = await fetch("/api/organizations/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization: trimmed }),
      });
      const payload = (await res.json()) as OrganizationResearchResponse & {
        error?: string;
      };

      if (!res.ok) {
        throw new Error(payload?.error || "Organization research failed.");
      }

      const updatedOrganization = payload.organization;
      const key = normalizeOrganizationName(updatedOrganization.name);
      setOrganizationsByName((prev) => ({
        ...prev,
        [key]: updatedOrganization,
      }));
      setOrganizationResearchStatuses((prev) => ({
        ...prev,
        [key]: `Research updated for ${updatedOrganization.name}.`,
      }));
    } catch (err) {
      setOrganizationResearchErrors((prev) => ({
        ...prev,
        [normalizedName]:
          err instanceof Error
            ? err.message
            : "Unable to run organization research.",
      }));
    } finally {
      setResearchingOrganizations((prev) => {
        const next = { ...prev };
        delete next[normalizedName];
        return next;
      });
    }
  }, []);

  useEffect(() => {
    void loadExistingLeads();
    void loadOrganizations();
  }, [loadExistingLeads, loadOrganizations]);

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
      setImportStatus(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImporting(false);
    }
  };

  const openComposer = async (lead: Lead) => {
    if (!lead.id) {
      return;
    }
    setComposerLead(lead);
    setComposerOpen(true);
    setComposerStatus(null);
    setLeadImage(null);
    setLeadImageStatus(null);
    setLeadImageAttempts([]);
    setLeadImagePrompt("");
    setOpenOrganizationPeek(null);
    setComposerLoading(true);
    try {
      const res = await fetch("/api/email-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead.id }),
      });
      const payload = (await res.json()) as TemplateResponse;
      if (!res.ok) {
        throw new Error(
          (payload as { error?: string })?.error || "Failed to load template."
        );
      }
      setEmailSubject(payload.subject);
      setEmailBody(payload.text);
      setEmailHtml(payload.html);
      setEmailFormat("html");
    } catch (err) {
      setComposerStatus(
        err instanceof Error ? err.message : "Template load failed."
      );
    } finally {
      setComposerLoading(false);
    }
    void loadLeadImage(lead.id);
  };

  const closeComposer = () => {
    setComposerOpen(false);
    setComposerLead(null);
    setComposerStatus(null);
    setLeadImage(null);
    setLeadImageStatus(null);
    setLeadImageAttempts([]);
    setLeadImagePrompt("");
    setOpenOrganizationPeek(null);
  };

  const loadLeadImage = async (leadId: number) => {
    setLoadingLeadImage(true);
    setLeadImageStatus(null);
    try {
      const res = await fetch(`/api/lead-images?leadId=${leadId}`);
      const payload = (await res.json()) as LeadImagesResponse;
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to load lead image.");
      }
      const images = payload?.images ?? (payload?.image ? [payload.image] : []);
      setLeadImageAttempts(images);
      setLeadImage(payload?.image ?? null);
      setLeadImagePrompt(payload?.image?.prompt ?? "");
    } catch (err) {
      setLeadImageStatus(
        err instanceof Error ? err.message : "Lead image load failed."
      );
    } finally {
      setLoadingLeadImage(false);
    }
  };

  const handleGenerateLeadImage = async () => {
    if (!composerLead?.id) {
      return;
    }
    setGeneratingLeadImage(true);
    setLeadImageStatus(null);
    try {
      const res = await fetch("/api/lead-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: composerLead.id,
          provider: leadImageProvider,
          prompt: leadImagePrompt.trim(),
        }),
      });
      const payload = (await res.json()) as LeadImagesResponse;
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to generate image.");
      }
      const createdImage = payload?.image ?? null;
      if (!createdImage) {
        throw new Error("No image returned from generation.");
      }
      setLeadImage(createdImage);
      setLeadImagePrompt(createdImage.prompt);
      setLeadImageAttempts((prev) => [createdImage, ...prev]);
    } catch (err) {
      setLeadImageStatus(
        err instanceof Error ? err.message : "Image generation failed."
      );
    } finally {
      setGeneratingLeadImage(false);
    }
  };

  const handleSelectLeadImageAttempt = (imageId: number) => {
    const selectedImage = leadImageAttempts.find((item) => item.id === imageId) ?? null;
    setLeadImage(selectedImage);
    setLeadImagePrompt(selectedImage?.prompt ?? "");
  };

  const handleDeleteLeadImageAttempt = async (imageId: number) => {
    if (!composerLead?.id) {
      return;
    }
    setLeadImageStatus(null);
    try {
      const res = await fetch("/api/lead-images", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: composerLead.id,
          imageId,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to delete image attempt.");
      }
      setLeadImageAttempts((prev) => {
        const next = prev.filter((item) => item.id !== imageId);
        const stillSelected = next.find((item) => item.id === leadImage?.id) ?? null;
        setLeadImage(stillSelected ?? next[0] ?? null);
        if (!stillSelected) {
          setLeadImagePrompt((stillSelected ?? next[0])?.prompt ?? "");
        }
        return next;
      });
      setLeadImageStatus("Image attempt deleted.");
    } catch (err) {
      setLeadImageStatus(
        err instanceof Error ? err.message : "Failed to delete image attempt."
      );
    }
  };

  const handleInsertLeadImage = () => {
    if (!leadImage) {
      return;
    }
    const imageTag = `<img src="${leadImage.image_url}" alt="Målarboksframsida för ${leadImage.club_name}" style="max-width: 320px; width: 100%; height: auto;" />`;
    if (emailFormat === "html") {
      setEmailHtml((prev) =>
        prev.includes(leadImage.image_url)
          ? prev
          : prev.includes(leadImageToken)
            ? prev.replace(leadImageToken, imageTag)
            : `${prev}\n\n${imageTag}`
      );
    } else {
      const line = `Image: ${leadImage.image_url}`;
      setEmailBody((prev) =>
        prev.includes(leadImage.image_url)
          ? prev
          : prev.includes(leadImageToken)
            ? prev.replace(leadImageToken, line)
            : `${prev}\n\n${line}`
      );
    }
  };

  const handleSaveDraft = async () => {
    if (!composerLead?.id) {
      return;
    }
    setSavingDraft(true);
    setComposerStatus(null);
    try {
      const res = await fetch("/api/email-drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: composerLead.id,
          subject: emailSubject,
          text: emailBody,
          html: emailFormat === "html" ? emailHtml : undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to create draft.");
      }
      setComposerStatus(`Draft created for ${payload.recipient}.`);
    } catch (err) {
      setComposerStatus(err instanceof Error ? err.message : "Draft failed.");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSendEmail = async () => {
    if (!composerLead?.id) {
      return;
    }
    setSendingEmail(true);
    setComposerStatus(null);
    try {
      const res = await fetch("/api/email-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: composerLead.id,
          subject: emailSubject,
          text: emailBody,
          html: emailFormat === "html" ? emailHtml : undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to send email.");
      }
      setComposerStatus(`Email sent to ${payload.recipient}.`);
      await loadExistingLeads();
    } catch (err) {
      setComposerStatus(err instanceof Error ? err.message : "Send failed.");
    } finally {
      setSendingEmail(false);
    }
  };

  const sortedLeads = useMemo(() => {
    const leads = [...existingLeads];
    leads.sort((a, b) => {
      const aValue = sortValue(a, sortConfig.key);
      const bValue = sortValue(b, sortConfig.key);
      if (typeof aValue === "number" && typeof bValue === "number") {
        return sortConfig.direction === "asc" ? aValue - bValue : bValue - aValue;
      }
      const comparison = aValue.toString().localeCompare(bValue.toString());
      return sortConfig.direction === "asc" ? comparison : -comparison;
    });
    return leads;
  }, [existingLeads, sortConfig]);

  const handleSort = (key: SortKey) => {
    if (key === "sentEmails" && loadingSentEmailActivity) {
      return;
    }

    setSortConfig((prev) => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === "asc" ? "desc" : "asc",
        };
      }
      return { key, direction: "asc" };
    });
  };

  const getSortLabel = (key: SortKey) => {
    if (sortConfig.key !== key) {
      return "";
    }
    return sortConfig.direction === "asc" ? "▲" : "▼";
  };

  const renderOrganizationPeek = (company?: string | null) => {
    const normalizedCompany = normalizeOrganizationName(company);
    const org = organizationsByName[normalizedCompany];
    const sourceLinks = Array.isArray(org?.sources) ? org.sources.slice(0, 3) : [];
    const hasCompany = Boolean(company?.trim());
    const isResearching = Boolean(researchingOrganizations[normalizedCompany]);

    return (
      <div className="absolute left-0 top-full z-20 w-[min(32rem,calc(100vw-4rem))] translate-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Organization context
            </p>
            <h4 className="mt-1 text-sm font-semibold text-slate-900">
              {company || "Company TBD"}
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setOpenOrganizationPeek(null)}
            className="text-xs text-slate-500 hover:text-slate-700"
          >
            Close
          </button>
        </div>
        {organizationLoadError ? (
          <p className="mt-3 text-xs text-amber-700">{organizationLoadError}</p>
        ) : null}
        <div className="mt-3 grid gap-3 text-xs text-slate-700">
          <div className="flex items-center justify-between gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-600">
              {org?.updatedAt
                ? `Updated ${formatDateTime(org.updatedAt)}`
                : "No research saved yet."}
            </p>
            <button
              type="button"
              onClick={() => void runOrganizationResearch(company || "")}
              disabled={!hasCompany || isResearching}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isResearching
                ? "Researching..."
                : org?.updatedAt
                  ? "Refresh research"
                  : "Run research"}
            </button>
          </div>
          {organizationResearchStatuses[normalizedCompany] ? (
            <p className="text-[11px] text-emerald-700">
              {organizationResearchStatuses[normalizedCompany]}
            </p>
          ) : null}
          {organizationResearchErrors[normalizedCompany] ? (
            <p className="text-[11px] text-red-600">
              {organizationResearchErrors[normalizedCompany]}
            </p>
          ) : null}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Description
            </p>
            <p className="mt-1 whitespace-pre-wrap">{org?.description || "No research summary yet."}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Fan motifs
            </p>
            <p className="mt-1 whitespace-pre-wrap">{org?.fanMotifs || "No fan motifs saved yet."}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Fanbase comparison
            </p>
            <p className="mt-1 whitespace-pre-wrap">
              {org?.fanbaseComparison || "No fanbase comparison saved yet."}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Sources
            </p>
            {sourceLinks.length ? (
              <ul className="mt-1 space-y-1">
                {sourceLinks.map((source) => (
                  <li key={`${source.title}-${source.url}`}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline"
                    >
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-slate-500">No sources saved yet.</p>
            )}
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <p className="text-[11px] text-slate-500">
            Updated: {formatDateTime(org?.updatedAt ?? undefined)}
          </p>
          <Link href="/organizations" className="text-xs font-medium text-slate-700 hover:text-slate-900">
            Open organizations
          </Link>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Leads</h1>
            <p className="text-xs text-slate-500">Staffli B2B</p>
          </div>
          <nav className="flex items-center gap-3 text-sm text-slate-600">
            <Link className="hover:text-slate-900" href="/">
              Home
            </Link>
            <Link className="font-medium text-slate-900" href="/leads">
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

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
                Lead management
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Track outreach and manage your existing leads in one place.
              </p>
            </div>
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
              CSV headers supported: name, email, role, company, location, phone,
              summary, notes, linkedin_url.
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
          {sentEmailError ? (
            <p className="mt-3 text-sm text-amber-600">
              Sent email lookup failed: {sentEmailError}
            </p>
          ) : null}
          {loadingSentEmailActivity ? (
            <p className="mt-3 text-sm text-slate-500">
              Loading sent email activity...
            </p>
          ) : null}
          {!loadingExisting && !existingLeads.length ? (
            <p className="mt-3 text-sm text-slate-500">No leads yet.</p>
          ) : null}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="sticky top-0 z-10 -mx-5 mb-4 flex flex-wrap gap-2 border-b border-slate-200 bg-white px-5 pb-4 pt-1">
            {([
              ["name", "Name"],
              ["role", "Role"],
              ["company", "Company"],
              ["location", "Location"],
              ["email", "Email"],
              ["linkedin_url", "LinkedIn"],
              ["phone", "Phone"],
              ["status", "Status"],
              ["replied", "Replied"],
              ["relevance_score", "Score"],
              ["created_at", "Added"],
              ["sentEmails", "Sent emails"],
              ["summary", "Summary"],
            ] as Array<[SortKey, string]>).map(([key, label]) => {
              const sentActivityLoading =
                key === "sentEmails" && loadingSentEmailActivity;

              return (
                <button
                  key={key}
                  type="button"
                  disabled={sentActivityLoading}
                  title={
                    sentActivityLoading
                      ? "Sent email activity is still loading"
                      : undefined
                  }
                  onClick={() => handleSort(key)}
                  className={`rounded-full border px-3 py-1 text-xs ${
                    sentActivityLoading
                      ? "cursor-not-allowed border-slate-200 text-slate-400"
                      : sortConfig.key === key
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700"
                  }`}
                >
                  {label} {getSortLabel(key)}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            {sortedLeads.map((lead) => {
              const latestSentAt = getLatestSentAt(lead);
              const linkedInUrl = extractLinkedInUrl(lead.linkedin_url);
              const organizationPeekKey = `${lead.id ?? lead.email ?? lead.company}-org`;

              return (
                <article
                  key={lead.id ?? `${lead.company}-${lead.email}`}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                        Organization
                      </p>
                      <div className="relative inline-block">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenOrganizationPeek((prev) =>
                              prev === organizationPeekKey ? null : organizationPeekKey
                            )
                          }
                          className="group inline-flex items-center gap-1 text-left"
                        >
                          <h3 className="text-base font-semibold text-slate-900 group-hover:text-slate-700">
                            {lead.company || "Company TBD"}
                          </h3>
                          <span className="text-xs text-slate-500 group-hover:text-slate-700">
                            ⓘ
                          </span>
                        </button>
                        {openOrganizationPeek === organizationPeekKey
                          ? renderOrganizationPeek(lead.company)
                          : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        {lead.name || "Unknown"}
                      </p>
                      <p className="text-sm text-slate-700">{lead.role || "Role TBD"}</p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => void openComposer(lead)}
                        disabled={!lead.email}
                        className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 disabled:opacity-50"
                      >
                        Preview & edit
                      </button>
                      <Link
                        href={
                          lead.id
                            ? `/coloring-books?leadId=${lead.id}&company=${encodeURIComponent(
                              lead.company || ""
                            )}`
                            : "/coloring-books"
                        }
                        className="rounded border border-slate-300 bg-white px-3 py-1 text-center text-xs text-slate-700"
                      >
                        Create coloring book
                      </Link>
                    </div>
                  </div>

                  <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <dt className="text-slate-400">Email</dt>
                      <dd className="break-all text-slate-700">{lead.email || "Email TBD"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Location</dt>
                      <dd className="text-slate-700">{lead.location || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">LinkedIn</dt>
                      <dd className="text-slate-700">
                        {linkedInUrl ? (
                          <a
                            href={linkedInUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline"
                          >
                            Profile
                          </a>
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Phone</dt>
                      <dd className="text-slate-700">{lead.phone || "Phone TBD"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Status</dt>
                      <dd className="text-slate-700">{lead.status || "new"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Replied</dt>
                      <dd className="text-slate-700">{lead.replied ? "Yes" : "No"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Score</dt>
                      <dd className="text-slate-700">{lead.relevance_score ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Added</dt>
                      <dd className="text-slate-700">{formatDateTime(lead.created_at)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Sent emails</dt>
                      <dd className="text-slate-700">
                        {loadingSentEmailActivity && lead.email ? (
                          <span className="text-slate-400">Loading...</span>
                        ) : lead.sentEmails && lead.sentEmails.length ? (
                          <span>
                            {formatDateTime(latestSentAt ?? undefined)} ({lead.sentEmails.length} total)
                          </span>
                        ) : (
                          <span className="text-slate-400">Not sent</span>
                        )}
                      </dd>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <dt className="text-slate-400">Summary</dt>
                      <dd className="whitespace-pre-wrap text-slate-700">
                        {lead.summary || "—"}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        </section>
        {composerOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 py-8">
            <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg bg-white shadow-xl">
              <div className="flex items-start justify-between gap-4 p-6 pb-0">
                <div>
                  <h2 className="text-lg font-semibold">Email draft</h2>
                  <p className="text-xs text-slate-500">{composerLead?.name || "Unknown"}</p>
                  <div className="relative mt-1 inline-block">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenOrganizationPeek((prev) =>
                          prev === "composer-org" ? null : "composer-org"
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      {composerLead?.company || "Company TBD"} <span>ⓘ</span>
                    </button>
                    {openOrganizationPeek === "composer-org"
                      ? renderOrganizationPeek(composerLead?.company)
                      : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeComposer}
                  className="text-sm text-slate-500 hover:text-slate-700"
                >
                  Close
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6">
                {composerLoading ? (
                  <p className="text-sm text-slate-500">
                    Loading email template...
                  </p>
                ) : (
                  <div className="grid gap-4">
                    <label className="grid gap-1 text-sm text-slate-700">
                      Subject
                      <input
                        value={emailSubject}
                        onChange={(event) => setEmailSubject(event.target.value)}
                        className="rounded border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="grid gap-1 text-sm text-slate-700">
                      Format
                      <select
                        value={emailFormat}
                        onChange={(event) =>
                          setEmailFormat(event.target.value as "text" | "html")
                        }
                        className="rounded border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="text">Plain text</option>
                        <option value="html">HTML</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm text-slate-700">
                      Message
                      {emailFormat === "html" ? (
                        <textarea
                          value={emailHtml}
                          onChange={(event) => setEmailHtml(event.target.value)}
                          className="min-h-[220px] rounded border border-slate-300 px-3 py-2 text-sm leading-6"
                        />
                      ) : (
                        <textarea
                          value={emailBody}
                          onChange={(event) => setEmailBody(event.target.value)}
                          className="min-h-[220px] rounded border border-slate-300 px-3 py-2 text-sm leading-6"
                        />
                      )}
                    </label>
                    <div className="rounded border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                            Lead image
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            Generera en kvadratisk målarboksframsida och spara den
                            i Supabase.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-2 text-xs text-slate-600">
                            Provider
                            <select
                              value={leadImageProvider}
                              onChange={(event) =>
                                setLeadImageProvider(
                                  event.target.value as ImageProvider
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                            >
                              <option value="gemini">Gemini</option>
                              <option value="openai">OpenAI</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={handleGenerateLeadImage}
                            disabled={generatingLeadImage}
                            className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 disabled:opacity-50"
                          >
                            {generatingLeadImage
                              ? "Generating..."
                              : "Generate image"}
                          </button>
                          <button
                            type="button"
                            onClick={handleInsertLeadImage}
                            disabled={!leadImage}
                            className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                          >
                            Insert into email
                          </button>
                        </div>
                      </div>
                      {leadImageStatus ? (
                        <p className="mt-2 text-xs text-slate-600">
                          {leadImageStatus}
                        </p>
                      ) : null}
                      <label className="mt-3 grid gap-1 text-xs text-slate-600">
                        Bildprompt
                        <textarea
                          value={leadImagePrompt}
                          onChange={(event) => setLeadImagePrompt(event.target.value)}
                          placeholder="Skriv en egen prompt för bilden..."
                          className="min-h-[72px] rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                        />
                      </label>
                      {loadingLeadImage ? (
                        <p className="mt-2 text-xs text-slate-500">
                          Loading lead image...
                        </p>
                      ) : null}
                      {leadImage ? (
                        <div className="mt-3 grid gap-3 md:grid-cols-[180px,1fr]">
                          <div className="overflow-hidden rounded border border-slate-200 bg-white">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={leadImage.image_url}
                              alt={`Målarboksframsida för ${leadImage.club_name}`}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="space-y-2 text-xs text-slate-600">
                            <div>
                              <span className="font-semibold text-slate-700">
                                Club:
                              </span>{" "}
                              {leadImage.club_name}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-700">
                                Prompt:
                              </span>{" "}
                              {leadImage.prompt}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-700">
                                Model:
                              </span>{" "}
                              {leadImage.model}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-700">
                                Stored:
                              </span>{" "}
                              {formatDateTime(leadImage.created_at)}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-slate-500">
                          No image generated yet for this lead.
                        </p>
                      )}
                      {leadImageAttempts.length ? (
                        <div className="mt-3 space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                            Attempts
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {leadImageAttempts.map((attempt, index) => (
                              <div
                                key={attempt.id}
                                className={`rounded border p-2 text-xs ${
                                  leadImage?.id === attempt.id
                                    ? "border-slate-900 bg-slate-100"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectLeadImageAttempt(attempt.id)}
                                  className="w-full text-left text-slate-700"
                                >
                                  Attempt {leadImageAttempts.length - index} • {formatDateTime(attempt.created_at)}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteLeadImageAttempt(attempt.id)}
                                  className="mt-2 text-red-600 hover:text-red-700"
                                >
                                  Delete
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                    {emailFormat === "html" ? (
                      <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                          HTML preview
                        </div>
                        <div
                          className="prose prose-sm mt-2 max-w-none text-slate-700"
                          dangerouslySetInnerHTML={{ __html: emailHtml }}
                        />
                      </div>
                    ) : null}
                  </div>
                )}
                {composerStatus ? (
                  <p className="mt-4 text-sm text-slate-600">{composerStatus}</p>
                ) : null}
                <p className="mt-2 text-xs text-slate-400">
                  Sending appends the message to the configured IMAP Sent mailbox.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-6 pt-4">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={
                    composerLoading ||
                    savingDraft ||
                    !emailSubject ||
                    (emailFormat === "html" ? !emailHtml : !emailBody)
                  }
                  className="rounded border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 disabled:opacity-50"
                >
                  {savingDraft ? "Saving draft..." : "Save draft"}
                </button>
                <button
                  type="button"
                  onClick={handleSendEmail}
                  disabled={
                    composerLoading ||
                    sendingEmail ||
                    !emailSubject ||
                    (emailFormat === "html" ? !emailHtml : !emailBody)
                  }
                  className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {sendingEmail ? "Sending..." : "Send email"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
