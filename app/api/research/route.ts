import { NextResponse } from "next/server";
import { tavily } from "@tavily/core";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { extractLinkedInUrl } from "@/app/lib/linkedin";

type LeadSource = {
  title: string;
  url: string;
};

type Lead = {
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

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function quoteValue(value: string) {
  return `"${value.replace(/"/g, '\\"')}"`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    const maxResults =
      typeof body?.maxResults === "number" ? body.maxResults : 8;

    if (!query) {
      return NextResponse.json({ error: "Missing query." }, { status: 400 });
    }

    const tavilyKey = process.env.TAVILY_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (!tavilyKey || !geminiKey) {
      return NextResponse.json(
        { error: "Missing TAVILY_API_KEY or GEMINI_API_KEY." },
        { status: 500 }
      );
    }

    const tvly = tavily({ apiKey: tavilyKey });
    const search = await tvly.search(query, {
      searchDepth: "advanced",
      maxResults: Math.min(Math.max(maxResults, 1), 12),
      includeAnswer: true,
      includeRawContent: "text",
    });

    const sources: LeadSource[] = (search.results || []).map((result) => ({
      title: result.title,
      url: result.url,
    }));

    const context = (search.results || [])
      .map(
        (result, index) =>
          `${index + 1}. ${result.title}\n${result.url}\n${result.content || ""
          }\n`
      )
      .join("\n");

    const prompt = `You are a sales research assistant focused on finding valid email addresses for sales outreach.
Build a lightweight lead list for the request below.
Return JSON only with this shape:
{
  "notes": string,
  "leads": [
    {
      "name": string,
      "role": string,
      "company": string,
      "location": string,
      "email": string,
      "linkedin_url": string,
      "relevance_score": number,
      "notes": string,
      "phone": string,
      "summary": string,
      "sources": [{ "title": string, "url": string }]
    }
  ]
}

Rules:
- Only return leads that include a valid email address.
- Do not include leads without an email.
- Prefer company-domain emails over generic ones when possible.
- Only use emails explicitly present in the sources; do not guess.
- Keep leads concise and high-confidence based on the sources.
- If a name is unknown, use "Unknown".
- Use only provided sources.
- Keep summaries to one sentence.

Request: ${query}

Sources:
${context}`.trim();

    console.log(`[AI] Researching leads:
- Query: ${query}
- Full Prompt:
${prompt}`);

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      apiVersion: "v1beta",
    });

    const result = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });
    const responseText = result.text ?? "";
    const parsed = safeJsonParse(responseText);
    const parsedRecord =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;

    const notes = typeof parsedRecord?.notes === "string" ? parsedRecord.notes : "";
    const parsedLeads = Array.isArray(parsedRecord?.leads) ? parsedRecord.leads : [];
    const rawLeads: Lead[] = parsedLeads.map((lead) => {
      const leadRecord =
        lead && typeof lead === "object"
          ? (lead as Record<string, unknown>)
          : {};
      const rawSources = Array.isArray(leadRecord.sources) ? leadRecord.sources : [];
      return {
        name: typeof leadRecord.name === "string" ? leadRecord.name : "Unknown",
        role: typeof leadRecord.role === "string" ? leadRecord.role : "Unknown",
        company: typeof leadRecord.company === "string" ? leadRecord.company : "Unknown",
        location: typeof leadRecord.location === "string" ? leadRecord.location : "",
        email: typeof leadRecord.email === "string" ? leadRecord.email : "",
        linkedinUrl:
          extractLinkedInUrl(
            typeof leadRecord.linkedin_url === "string"
              ? leadRecord.linkedin_url
              : typeof leadRecord.linkedinUrl === "string"
                ? leadRecord.linkedinUrl
                : ""
          ) ?? "",
        relevanceScore:
          typeof leadRecord.relevance_score === "number"
            ? Math.round(leadRecord.relevance_score)
            : null,
        notes: typeof leadRecord.notes === "string" ? leadRecord.notes : "",
        phone: typeof leadRecord.phone === "string" ? leadRecord.phone : "",
        summary: typeof leadRecord.summary === "string" ? leadRecord.summary : "",
        sources: rawSources.filter(
          (source): source is LeadSource =>
            !!source &&
            typeof source === "object" &&
            typeof (source as Record<string, unknown>).title === "string" &&
            typeof (source as Record<string, unknown>).url === "string"
        ),
      };
    });
    const leads = rawLeads.filter((lead) => {
      const email = lead.email?.toLowerCase() || "";
      return email && email !== "unknown";
    });

    let stored = false;
    let dbError: string | undefined;
    let inserted = 0;

    const supabase = getSupabaseAdmin();
    if (supabase && leads.length) {
      const normalized = leads.map((lead) => ({
        ...lead,
        email: lead.email?.toLowerCase() || "",
      }));
      const emails = normalized
        .map((lead) => lead.email)
        .filter((email) => email && email !== "unknown");
      const names = normalized.map((lead) => lead.name);
      const companies = normalized.map((lead) => lead.company);

      const existing = supabase
        .from("leads")
        .select("id,name,company,email")
        .or(
          [
            emails.length
              ? `email.in.(${emails.map((email) => quoteValue(email)).join(",")})`
              : "",
            names.length && companies.length
              ? `and(name.in.(${names.map((name) => quoteValue(name)).join(",")}),company.in.(${companies.map((company) => quoteValue(company)).join(",")}))`
              : "",
          ]
            .filter(Boolean)
            .join(",")
        );

      const { data: existingRows, error: existingError } = await existing;
      if (existingError) {
        dbError = existingError.message;
      } else {
        const existingEmailSet = new Set(
          (existingRows || [])
            .map((row) => row.email?.toLowerCase())
            .filter(Boolean)
        );
        const existingNameCompanySet = new Set(
          (existingRows || []).map(
            (row) => `${row.name || ""}::${row.company || ""}`.toLowerCase()
          )
        );

        const uniqueLeads = normalized.filter((lead) => {
          if (lead.email && lead.email !== "unknown") {
            return !existingEmailSet.has(lead.email);
          }
          const key = `${lead.name}::${lead.company}`.toLowerCase();
          return !existingNameCompanySet.has(key);
        });

        if (uniqueLeads.length) {
          const inserts = uniqueLeads.map((lead) => ({
            name: lead.name,
            role: lead.role,
            company: lead.company,
            email: lead.email || null,
            linkedin_url: lead.linkedinUrl || null,
            relevance_score: lead.relevanceScore ?? null,
            notes: lead.notes || null,
            summary: lead.summary,
            phone: lead.phone || null,
          }));

          const { error } = await supabase.from("leads").insert(inserts);
          if (error) {
            dbError = error.message;
          } else {
            stored = true;
            inserted = uniqueLeads.length;
          }
        } else {
          stored = true;
        }
      }
    }

    const payload: ResearchResponse = {
      query,
      notes,
      leads,
      sources,
      stored,
      inserted,
      resultCount: sources.length,
      rawLeadCount: rawLeads.length,
      emailLeadCount: leads.length,
      responseTimeMs: search?.responseTime ?? 0,
      ...(dbError ? { dbError } : {}),
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
