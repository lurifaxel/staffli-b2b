import { NextResponse } from "next/server";
import { tavily } from "@tavily/core";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import {
  DEFAULT_ORGANIZATION_PROMPT,
  applyOrganizationPrompt,
  buildOrganizationSearchQuery,
} from "@/app/lib/organizationResearch";
import { isMockMode } from "@/app/lib/mockMode";

type LeadSource = {
  title: string;
  url: string;
};

type OrganizationResearch = {
  name: string;
  description: string;
  fanbaseComparison: string;
  fanMotifs: string;
  content: string;
  sources: LeadSource[];
  updatedAt: string;
};

type OrganizationResearchResponse = {
  organization: OrganizationResearch;
  query: string;
  prompt: string;
  responseTimeMs: number;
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
    const organization =
      typeof body?.organization === "string" ? body.organization.trim() : "";
    const customPrompt =
      typeof body?.prompt === "string" && body.prompt.trim()
        ? body.prompt.trim()
        : DEFAULT_ORGANIZATION_PROMPT;

    if (!organization) {
      return NextResponse.json(
        { error: "Missing organization name." },
        { status: 400 }
      );
    }

    if (isMockMode()) {
      const updatedAt = new Date().toISOString();
      const payload: OrganizationResearchResponse = {
        organization: {
          name: organization,
          description: `Mock profile for ${organization}.`,
          fanbaseComparison:
            `${organization} has one of the larger fanbases in its country based on recent attendance and national visibility estimates.`,
          fanMotifs: "Club colors, mascots, and signature chants.",
          content: `### Description\nMock profile for ${organization}.\n\n### Fanbase Comparison\n${organization} has one of the larger fanbases in its country based on recent attendance and national visibility estimates.\n\n### Fan Motifs\nClub colors, mascots, and signature chants.\n\n### Sources\n- [Mock Source](https://example.com)`,
          sources: [],
          updatedAt,
        },
        query: buildOrganizationSearchQuery(customPrompt, organization),
        prompt: customPrompt,
        responseTimeMs: 0,
      };
      return NextResponse.json(payload);
    }

    const tavilyKey = process.env.TAVILY_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (!tavilyKey || !geminiKey) {
      return NextResponse.json(
        { error: "Missing TAVILY_API_KEY or GEMINI_API_KEY." },
        { status: 500 }
      );
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    const query = buildOrganizationSearchQuery(customPrompt, organization);

    const tvly = tavily({ apiKey: tavilyKey });
    const search = await tvly.search(query, {
      searchDepth: "advanced",
      maxResults: 10,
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

    const aiPrompt = `You are a research assistant compiling organization insights for sales outreach.
Return JSON only with this shape:
{
  "description": string,
  "fanbase_comparison": string,
  "fan_motifs": string
}

Rules:
- Keep the description to 2-3 sentences.
- Include a short fanbase comparison versus other clubs in the same country.
- Prefer concrete indicators when available (attendance, membership, social following, surveys).
- If exact numbers are uncertain, say it is an estimate and avoid fabricated precision.
- Summarize special motifs, rituals, or themes fans of the club may enjoy.
- Only use details supported by the sources.

Request:
${applyOrganizationPrompt(customPrompt, organization)}

Sources:
${context}`.trim();

    console.log(`[AI] Researching organization: ${organization}
- Query: ${query}
- Full Prompt:
${aiPrompt}`);

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      apiVersion: "v1beta",
    });

    const result = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: aiPrompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });

    const responseText = result.text ?? "";
    const parsed = safeJsonParse(responseText);
    const description =
      typeof parsed?.description === "string" ? parsed.description.trim() : "";
    const fanbaseComparison =
      typeof parsed?.fanbase_comparison === "string"
        ? parsed.fanbase_comparison.trim()
        : "";
    const fanMotifs =
      typeof parsed?.fan_motifs === "string" ? parsed.fan_motifs.trim() : "";

    const content = `### Description
${description}

### Fanbase Comparison
${fanbaseComparison}

### Fan Motifs
${fanMotifs}

### Sources
${sources.map((s) => `- [${s.title}](${s.url})`).join("\n")}`.trim();

    const updatedAt = new Date().toISOString();
    const { error } = await supabase.from("organizations").upsert(
      {
        name: organization,
        description: description || null,
        fanbase_comparison: fanbaseComparison || null,
        fan_motifs: fanMotifs || null,
        content,
        sources,
        updated_at: updatedAt,
      },
      { onConflict: "name" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const payload: OrganizationResearchResponse = {
      organization: {
        name: organization,
        description,
        fanbaseComparison,
        fanMotifs,
        content,
        sources,
        updatedAt,
      },
      query,
      prompt: customPrompt,
      responseTimeMs: search?.responseTime ?? 0,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("Organization research error:", err);
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
