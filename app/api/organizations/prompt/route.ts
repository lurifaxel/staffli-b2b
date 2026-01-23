import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { DEFAULT_ORGANIZATION_PROMPT } from "@/app/lib/organizationResearch";
import { isMockMode } from "@/app/lib/mockMode";

type PromptResponse = {
  prompt: string;
};

let mockPrompt = DEFAULT_ORGANIZATION_PROMPT;

export async function GET() {
  if (isMockMode()) {
    const payload: PromptResponse = { prompt: mockPrompt };
    return NextResponse.json(payload);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const { data, error } = await supabase
    .from("organization_research_settings")
    .select("prompt")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const prompt = data?.prompt?.trim() || DEFAULT_ORGANIZATION_PROMPT;
  if (!data?.prompt) {
    await supabase
      .from("organization_research_settings")
      .upsert({ id: 1, prompt });
  }

  const payload: PromptResponse = { prompt };
  return NextResponse.json(payload);
}

export async function PUT(req: Request) {
  if (isMockMode()) {
    const body = await req.json().catch(() => null);
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt text is required." },
        { status: 400 }
      );
    }
    mockPrompt = prompt;
    const payload: PromptResponse = { prompt };
    return NextResponse.json(payload);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return NextResponse.json(
      { error: "Prompt text is required." },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from("organization_research_settings")
    .upsert({ id: 1, prompt, updated_at: new Date().toISOString() });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const payload: PromptResponse = { prompt };
  return NextResponse.json(payload);
}
