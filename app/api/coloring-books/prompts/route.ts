import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { isMockMode } from "@/app/lib/mockMode";

const PROMPT_COUNT = 24;

type PromptResponse = {
  prompts: string[];
};

const safeJsonParse = (text: string) => {
  try {
    return JSON.parse(text) as PromptResponse | null;
  } catch {
    return null;
  }
};

const buildFallbackPrompts = (seedPrompt: string, organization: string) => {
  const base = seedPrompt.trim() || "Playful animals and cozy scenes";
  const orgNote = organization ? ` for ${organization}` : "";
  return Array.from({ length: PROMPT_COUNT }, (_, index) =>
    `Page ${index + 1}: ${base}${orgNote}, square coloring book illustration.`
  );
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const seedPrompt = typeof body?.seedPrompt === "string" ? body.seedPrompt : "";
  const organization =
    typeof body?.organization === "string" ? body.organization : "";

  if (isMockMode()) {
    return NextResponse.json({
      prompts: buildFallbackPrompts(seedPrompt, organization),
    });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) {
    return NextResponse.json(
      { error: "Missing GEMINI_API_KEY." },
      { status: 500 }
    );
  }

  const ai = new GoogleGenAI({
    apiKey: geminiKey,
    apiVersion: "v1beta",
  });

  const prompt = `
Generate ${PROMPT_COUNT} unique, cohesive coloring book page prompts.
- Seed prompt: ${seedPrompt || "(none)"}
- Organization: ${organization || "(none)"}

Rules:
- Keep prompts concise (1 sentence each).
- Every prompt must describe a square coloring book page.
- Avoid text inside the artwork.
- Make prompts kid-friendly and varied.
- Return JSON only: { "prompts": string[] }
`;

  const result = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

  const responseText = result.text ?? "";
  const parsed = safeJsonParse(responseText);
  const prompts = Array.isArray(parsed?.prompts)
    ? parsed?.prompts.filter((item) => typeof item === "string")
    : [];

  if (prompts.length >= PROMPT_COUNT) {
    return NextResponse.json({ prompts: prompts.slice(0, PROMPT_COUNT) });
  }

  const fallback = buildFallbackPrompts(seedPrompt, organization);
  const merged = [...prompts, ...fallback].slice(0, PROMPT_COUNT);

  return NextResponse.json({ prompts: merged });
}
