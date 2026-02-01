import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

// stable image generation model
const GEMINI_IMAGE_MODEL = "imagen-4.0-ultra-generate-001";
const OPENAI_IMAGE_MODEL = "gpt-image-1.5";

type ImageProvider = "gemini" | "openai";


type ImageResponse = {


  imageUrl: string;
  storagePath: string;
  createdAt: string;
  prompt: string;
  model: string;
};

const buildImagePrompt = (prompt: string, stylePrompt?: string) => {
  const base = `Målarbokssida: ${prompt}.`;
  const style = stylePrompt ? ` Stil: ${stylePrompt}.` : "";
  const suffix = " Simplified line art, thick black outlines, white background, no shading, no gray, high contrast. Professional minimalist clean lines. Square aspect ratio.";
  return `${base}${style}${suffix}`;
};

const getProvider = (value: unknown): ImageProvider =>
  value === "openai" ? "openai" : "gemini";




const createMockImageDataUrl = (prompt: string) => {
  const safePrompt = prompt.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="48" fill="#f8fafc" />
      <rect x="48" y="48" width="416" height="416" rx="36" fill="#ffffff" stroke="#cbd5f5" />
      <text x="256" y="230" text-anchor="middle" font-size="18" font-family="Arial" fill="#475569">
        mock coloring page
      </text>
      <text x="256" y="268" text-anchor="middle" font-size="12" font-family="Arial" fill="#64748b">
        ${safePrompt.slice(0, 80)}
      </text>
    </svg>
  `.trim();
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
};

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const bookId = typeof body?.bookId === "string" ? body.bookId : "";
    const prompt = typeof body?.prompt === "string" ? body.prompt : "";
    const stylePrompt = typeof body?.stylePrompt === "string" ? body.stylePrompt : "";
    const organization =
      typeof body?.organization === "string" ? body.organization : "";
    const index = Number(body?.index);
    const provider = getProvider(body?.provider);


    if (!bookId || !prompt || Number.isNaN(index)) {
      return NextResponse.json(
        { error: "Missing book id, prompt, or index." },
        { status: 400 }
      );
    }

    const selectedModel =
      provider === "openai" ? OPENAI_IMAGE_MODEL : GEMINI_IMAGE_MODEL;

    if (isMockMode()) {
      const createdAt = new Date().toISOString();
      const storagePath = `mock/coloring-books/${bookId}/image-${index}/${Date.now()}-${selectedModel}.svg`;
      return NextResponse.json({
        imageUrl: createMockImageDataUrl(prompt),
        storagePath,
        createdAt,
        prompt,
        model: selectedModel,
      });
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    const promptText = buildImagePrompt(prompt, stylePrompt);
    console.log(`[AI] Generating image with provider: ${provider}
- Input Prompt: ${prompt}
- Style: ${stylePrompt || "(none)"}
- Final AI Prompt: ${promptText}`);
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
            prompt: promptText,
            size: "1024x1024"
          }),
        }
      );

      if (!openaiResponse.ok) {
        const errorText = await openaiResponse.text();
        console.error("OpenAI image generation failed. Status:", openaiResponse.status, "Error:", errorText);
        return NextResponse.json(
          { error: `OpenAI failed: ${errorText}` },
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
        apiVersion: "v1beta",
      });

      const imageResponse = await ai.models.generateImages({
        model: GEMINI_IMAGE_MODEL,
        prompt: promptText,
        config: {
          numberOfImages: 1,
        },
      });

      imageBytes = imageResponse.generatedImages?.[0]?.image?.imageBytes ?? null;
    }

    if (!imageBytes) {
      console.error("Image generation failed.");
      return NextResponse.json(
        { error: "Image generation failed." },
        { status: 500 }
      );
    }

    const bytes = Buffer.from(imageBytes, "base64");
    const blob = new Blob([bytes], { type: "image/png" });
    const createdAt = new Date().toISOString();
    const storagePath = `coloring - books / ${bookId} / image - ${index} / ${Date.now()} - ${selectedModel}.png`;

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

    return NextResponse.json({
      imageUrl: signedUrlData.signedUrl,
      storagePath,
      createdAt,
      prompt,
      model: selectedModel,
    } satisfies ImageResponse);

  } catch (error) {
    console.error("Image generation error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
