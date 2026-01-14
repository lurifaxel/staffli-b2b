import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";
import { findMockLead } from "@/app/lib/mockLeads";

// gemini-2.5-flash-image
// gemini-3-pro-image-preview
const IMAGE_MODEL = "imagen-4.0-generate-001";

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
    const image = mockLeadImages
      .filter((record) => record.lead_id === leadId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
    return NextResponse.json({ image });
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
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const image = (data?.[0] as LeadImageRecord | undefined) ?? null;

  return NextResponse.json({ image });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const leadId = Number(body?.leadId);

  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  if (isMockMode()) {
    const lead = findMockLead(leadId);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }
    const clubName = lead.company?.trim() || "Okänd klubb";
    const prompt = buildPrompt(clubName);
    const record: MockImageRecord = {
      id: mockImageId++,
      lead_id: leadId,
      club_name: clubName,
      prompt,
      image_url: createMockImageDataUrl(clubName),
      storage_path: `mock/lead-images/${leadId}/${Date.now()}-${IMAGE_MODEL}.svg`,
      model: IMAGE_MODEL,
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

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) {
    return NextResponse.json(
      { error: "Missing GEMINI_API_KEY." },
      { status: 500 }
    );
  }

  const clubName = lead.company?.trim() || "Okänd klubb";
  const prompt = buildPrompt(clubName);

  const ai = new GoogleGenAI({
    apiKey: geminiKey,
    apiVersion: "v1beta",
  });

  const imageResponse = await ai.models.generateImages({
    model: IMAGE_MODEL,
    prompt,
    config: {
      numberOfImages: 1,
    },
  });

  const imageBytes =
    imageResponse.generatedImages?.[0]?.image?.imageBytes ?? null;

  if (!imageBytes) {
    return NextResponse.json(
      { error: "Image generation failed." },
      { status: 500 }
    );
  }

  const bytes = Buffer.from(imageBytes, "base64");
  const blob = new Blob([bytes], { type: "image/png" });
  const storagePath = `lead-images/${leadId}/${Date.now()}-${IMAGE_MODEL}.png`;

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
      model: IMAGE_MODEL,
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
