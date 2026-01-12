import { NextResponse } from "next/server";
import { tavily } from "@tavily/core";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";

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

function safeJsonParse(text: string) {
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
      maxResults: Math.min(Math.max(maxResults, 3), 12),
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
          `${index + 1}. ${result.title}\n${result.url}\n${
            result.content || ""
          }\n`
      )
      .join("\n");

    const prompt = `You are a sales research assistant. Build a lightweight lead list for the request below.
Return JSON only with this shape:
{
  "notes": string,
  "leads": [
    {
      "name": string,
      "role": string,
      "company": string,
      "location": string,
      "summary": string,
      "sources": [{ "title": string, "url": string }]
    }
  ]
}

Rules:
- Keep leads concise and high-confidence based on the sources.
- If a name is unknown, use "Unknown".
- Use only provided sources.
- Keep summaries to one sentence.

Request: ${query}

Sources:
${context}`.trim();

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

    const notes = typeof parsed?.notes === "string" ? parsed.notes : "";
    const leads: Lead[] = Array.isArray(parsed?.leads)
      ? parsed.leads.map((lead: Lead) => ({
          name: lead?.name || "Unknown",
          role: lead?.role || "Unknown",
          company: lead?.company || "Unknown",
          location: lead?.location || "",
          summary: lead?.summary || "",
          sources: Array.isArray(lead?.sources) ? lead.sources : [],
        }))
      : [];

    let stored = false;
    let dbError: string | undefined;

    const supabase = getSupabaseAdmin();
    if (supabase && leads.length) {
      const inserts = leads.map((lead) => ({
        name: lead.name,
        role: lead.role,
        company: lead.company,
        summary: lead.summary,
        sources: lead.sources,
        research_query: query,
      }));

      const { error } = await supabase.from("leads").insert(inserts);
      if (error) {
        dbError = error.message;
      } else {
        stored = true;
      }
    }

    const payload: ResearchResponse = {
      query,
      notes,
      leads,
      sources,
      stored,
      ...(dbError ? { dbError } : {}),
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
