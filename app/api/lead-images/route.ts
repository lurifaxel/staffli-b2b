import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";
import { findMockLead } from "@/app/lib/mockLeads";

const GOOGLE_IMAGE_MODEL = "imagen-4.0-ultra-generate-001";
const OPENAI_IMAGE_MODEL = "gpt-image-1";

type ImageProvider = "gemini" | "openai";

type LeadImageRecord = {
  id: number;
  lead_id: number;
  club_name: string;
  prompt: string;
  image_url: string;
  storage_path: string;
  model: string;
  created_at: string;
};

type MockImageRecord = LeadImageRecord & {
  storage_path: string;
};

let mockLeadImages: MockImageRecord[] = [];
let mockImageId = 1;

const buildPrompt = (clubName: string) =>
  `Skapa framsidan till en målarbok för barn åt ${clubName}. Den ska ha fina färger i stilen cute and comfy. Fyrkantig aspect ratio.`;

const getProvider = (value: unknown): ImageProvider =>
  value === "openai" ? "openai" : "gemini";

const createMockImageDataUrl = (clubName: string) => {
  const safeClubName = clubName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fde2e4" />
          <stop offset="100%" stop-color="#c5def1" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="48" fill="url(#bg)" />
      <rect x="48" y="48" width="416" height="416" rx="36" fill="#ffffff" opacity="0.7" />
      <text x="256" y="210" text-anchor="middle" font-size="32" font-family="Arial" fill="#1f2937">
        Målarbok
      </text>
      <text x="256" y="258" text-anchor="middle" font-size="24" font-family="Arial" fill="#475569">
        ${safeClubName}
      </text>
      <text x="256" y="312" text-anchor="middle" font-size="18" font-family="Arial" fill="#64748b">
        mock image
      </text>
    </svg>
  `.trim();
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const leadId = Number(searchParams.get("leadId"));

  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  if (isMockMode()) {
    const images = mockLeadImages
      .filter((record) => record.lead_id === leadId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return NextResponse.json({
      images,
      image: images[0] ?? null,
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const { data, error } = await supabase
    .from("lead_images")
    .select(
      "id,lead_id,club_name,prompt,image_url,storage_path,model,created_at"
    )
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const images = (data as LeadImageRecord[] | null) ?? [];

  return NextResponse.json({
    images,
    image: images[0] ?? null,
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const leadId = Number(body?.leadId);
  const provider = getProvider(body?.provider);
  const requestedPrompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";

  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  const selectedModel = provider === "openai" ? OPENAI_IMAGE_MODEL : GOOGLE_IMAGE_MODEL;

  if (isMockMode()) {
    const lead = findMockLead(leadId);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }
    const clubName = lead.company?.trim() || "Okänd klubb";
    const prompt = requestedPrompt || buildPrompt(clubName);
    const record: MockImageRecord = {
      id: mockImageId++,
      lead_id: leadId,
      club_name: clubName,
      prompt,
      image_url: createMockImageDataUrl(clubName),
      storage_path: `mock/lead-images/${leadId}/${Date.now()}-${selectedModel}.svg`,
      model: selectedModel,
      created_at: new Date().toISOString(),
    };
    mockLeadImages = [record, ...mockLeadImages];
    return NextResponse.json({ image: record });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id,company,name,email")
    .eq("id", leadId)
    .single();

  if (leadError || !lead) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }

  const clubName = lead.company?.trim() || "Okänd klubb";
  const prompt = requestedPrompt || buildPrompt(clubName);
  console.log(`[AI] Generating lead image for: ${clubName}
- Provider: ${provider}
- Prompt: ${prompt}`);
  let imageBytes: string | null = null;

  if (provider === "openai") {
    const openaiKey = process.env.OPENAI_API_KEY;
    if (!openaiKey) {
      return NextResponse.json(
        { error: "Missing OPENAI_API_KEY." },
        { status: 500 }
      );
    }

    const openaiResponse = await fetch(
      "https://api.openai.com/v1/images/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: OPENAI_IMAGE_MODEL,
          prompt,
          size: "1024x1024"
        }),
      }
    );

    if (!openaiResponse.ok) {
      const errorText = await openaiResponse.text();
      console.error("OpenAI image generation failed:", errorText);
      return NextResponse.json(
        { error: "Image generation failed." },
        { status: 500 }
      );
    }

    const openaiPayload = await openaiResponse.json();
    imageBytes = openaiPayload?.data?.[0]?.b64_json ?? null;
  } else {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: "Missing GEMINI_API_KEY." },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
    });

    const imageResponse = await ai.models.generateImages({
      model: GOOGLE_IMAGE_MODEL,
      prompt,
      config: {
        numberOfImages: 1,
      },
    });

    imageBytes = imageResponse.generatedImages?.[0]?.image?.imageBytes ?? null;
  }

  if (!imageBytes) {
    return NextResponse.json(
      { error: "Image generation failed." },
      { status: 500 }
    );
  }

  const bytes = Buffer.from(imageBytes, "base64");
  const blob = new Blob([bytes], { type: "image/png" });
  const storagePath = `lead-images/${leadId}/${Date.now()}-${selectedModel}.png`;

  const { error: uploadError } = await supabase.storage
    .from("files")
    .upload(storagePath, blob, {
      contentType: "image/png",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: signedUrlData, error: signedUrlError } = await supabase.storage
    .from("files")
    .createSignedUrl(storagePath, 60 * 60 * 24 * 365); // 1 year validity

  if (signedUrlError || !signedUrlData) {
    return NextResponse.json(
      { error: signedUrlError?.message || "Failed to generate signed URL." },
      { status: 500 }
    );
  }

  const imageUrl = signedUrlData.signedUrl;

  const { data: record, error: insertError } = await supabase
    .from("lead_images")
    .insert({
      lead_id: leadId,
      club_name: clubName,
      prompt,
      image_url: imageUrl,
      storage_path: storagePath,
      model: selectedModel,
    })
    .select(
      "id,lead_id,club_name,prompt,image_url,storage_path,model,created_at"
    )
    .single();

  if (insertError || !record) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to store image." },
      { status: 500 }
    );
  }

  return NextResponse.json({ image: record as LeadImageRecord });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const leadId = Number(body?.leadId);
  const imageId = Number(body?.imageId);

  if (!leadId || Number.isNaN(leadId) || !imageId || Number.isNaN(imageId)) {
    return NextResponse.json({ error: "Missing lead id or image id." }, { status: 400 });
  }

  if (isMockMode()) {
    const before = mockLeadImages.length;
    mockLeadImages = mockLeadImages.filter(
      (record) => !(record.id === imageId && record.lead_id === leadId)
    );
    if (mockLeadImages.length === before) {
      return NextResponse.json({ error: "Image not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const { data: existing, error: findError } = await supabase
    .from("lead_images")
    .select("id,storage_path")
    .eq("id", imageId)
    .eq("lead_id", leadId)
    .single();

  if (findError || !existing) {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }

  const { error: removeStorageError } = await supabase.storage
    .from("files")
    .remove([existing.storage_path]);

  if (removeStorageError) {
    return NextResponse.json({ error: removeStorageError.message }, { status: 500 });
  }

  const { error: deleteError } = await supabase
    .from("lead_images")
    .delete()
    .eq("id", imageId)
    .eq("lead_id", leadId);

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
