import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

// Best model for image Editing (Nano Banana Pro)
const EDIT_MODEL = "gemini-3-pro-image-preview";
const OPENAI_IMAGE_MODEL = "gpt-image-1.5";

type GeminiImagePart = {
    inlineData?: {
        data?: string;
    };
};

type GeminiGenerateContentResult = {
    candidates?: Array<{
        content?: {
            parts?: GeminiImagePart[];
        };
    }>;
};

const downloadImageSource = async (
    supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
    source: string
) => {
    if (source.startsWith("http://") || source.startsWith("https://")) {
        const response = await fetch(source);
        if (!response.ok) {
            return { data: null, error: { message: `Failed to fetch image URL (${response.status}).` } };
        }
        return { data: await response.blob(), error: null };
    }
    return supabase.storage.from("files").download(source);
};

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => null);
        const bookId = typeof body?.bookId === "string" ? body.bookId : "";
        const prompt = typeof body?.prompt === "string" ? body.prompt : "";
        const baseStoragePath = typeof body?.baseStoragePath === "string" ? body.baseStoragePath : "";
        const referenceStoragePath =
            typeof body?.referenceStoragePath === "string" ? body.referenceStoragePath : "";
        const provider = body?.provider === "openai" ? "openai" : "gemini";
        const index = Number(body?.index);

        if (!bookId || !prompt || !baseStoragePath || Number.isNaN(index)) {
            return NextResponse.json(
                { error: "Missing required fields for image editing." },
                { status: 400 }
            );
        }

        if (isMockMode()) {
            return NextResponse.json({
                imageUrl: "https://via.placeholder.com/1024?text=Edited+Image+Mock",
                storagePath: `mock/coloring-books/${bookId}/image-${index}/edited-${Date.now()}.png`,
                createdAt: new Date().toISOString(),
                prompt: `[Edited] ${prompt}`,
                model: EDIT_MODEL,
            });
        }

        const supabase = getSupabaseAdmin();
        if (!supabase) {
            return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
        }

        if (provider === "openai") {
            const openaiKey = process.env.OPENAI_API_KEY;
            if (!openaiKey) {
                return NextResponse.json({ error: "Missing OPENAI_API_KEY." }, { status: 500 });
            }

            // 1. Fetch base image from Supabase
            const [{ data: imageBlob, error: downloadError }, referenceDownload] = await Promise.all([
                downloadImageSource(supabase, baseStoragePath),
                referenceStoragePath
                    ? downloadImageSource(supabase, referenceStoragePath)
                    : Promise.resolve({ data: null, error: null }),
            ]);

            if (downloadError || !imageBlob) {
                return NextResponse.json(
                    { error: `Failed to download base image: ${downloadError?.message || "Not found"}` },
                    { status: 500 }
                );
            }
            if (referenceDownload?.error) {
                return NextResponse.json(
                    { error: `Failed to download reference image: ${referenceDownload.error.message}` },
                    { status: 500 }
                );
            }

            const formData = new FormData();
            formData.append("image", imageBlob, "image.png");
            if (referenceDownload?.data) {
                formData.append("image", referenceDownload.data, "reference.png");
            }
            const referenceNote = referenceDownload?.data
                ? "Du får även en referensbild som kan användas som visuell vägledning. Första bilden är basbilden, andra bilden är referensbilden."
                : "";
            const finalPrompt = `Redigera den här målarbokssidan: ${prompt}. ${referenceNote}.`;
            console.log(`[AI] Editing image with OpenAI:
- User Prompt: ${prompt}
- Reference Note: ${referenceNote}
- Final Prompt: ${finalPrompt}`);
            formData.append("prompt", finalPrompt);
            formData.append("model", OPENAI_IMAGE_MODEL);

            const openaiResponse = await fetch("https://api.openai.com/v1/images/edits", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${openaiKey}`,
                },
                body: formData,
            });

            if (!openaiResponse.ok) {
                const errorText = await openaiResponse.text();
                console.error("OpenAI image edit failed:", errorText);
                return NextResponse.json({ error: "OpenAI image editing failed." }, { status: 500 });
            }

            const openaiPayload = await openaiResponse.json();
            const editedImageBytes = openaiPayload?.data?.[0]?.b64_json;

            if (!editedImageBytes) {
                return NextResponse.json({ error: "No image returned from OpenAI." }, { status: 500 });
            }

            // 3. Upload to Supabase
            const bytes = Buffer.from(editedImageBytes, "base64");
            const blob = new Blob([bytes], { type: "image/png" });
            const createdAt = new Date().toISOString();
            const storagePath = `coloring-books/${bookId}/image-${index}/${Date.now()}-${OPENAI_IMAGE_MODEL}.png`;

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
                .createSignedUrl(storagePath, 60 * 60 * 24 * 365);

            if (signedUrlError || !signedUrlData) {
                return NextResponse.json({ error: "Failed to generate signed URL." }, { status: 500 });
            }

            return NextResponse.json({
                imageUrl: signedUrlData.signedUrl,
                storagePath,
                createdAt,
                prompt: `[Edit: ${prompt}]`,
                model: OPENAI_IMAGE_MODEL,
            });
        }

        const geminiKey = process.env.GEMINI_API_KEY;
        if (!geminiKey) {
            return NextResponse.json({ error: "Missing GEMINI_API_KEY." }, { status: 500 });
        }

        // 1. Fetch base image from Supabase
        const [{ data: imageBlob, error: downloadError }, referenceDownload] = await Promise.all([
            downloadImageSource(supabase, baseStoragePath),
            referenceStoragePath
                ? downloadImageSource(supabase, referenceStoragePath)
                : Promise.resolve({ data: null, error: null }),
        ]);

        if (downloadError || !imageBlob) {
            return NextResponse.json(
                { error: `Failed to download base image: ${downloadError?.message || "Not found"}` },
                { status: 500 }
            );
        }
        if (referenceDownload?.error) {
            return NextResponse.json(
                { error: `Failed to download reference image: ${referenceDownload.error.message}` },
                { status: 500 }
            );
        }

        const arrayBuffer = await imageBlob.arrayBuffer();
        const base64Image = Buffer.from(arrayBuffer).toString("base64");
        const referenceBase64 = referenceDownload?.data
            ? Buffer.from(await referenceDownload.data.arrayBuffer()).toString("base64")
            : null;

        // 2. Call AI for editing
        const ai = new GoogleGenAI({
            apiKey: geminiKey,
            apiVersion: "v1beta",
        });

        console.log(`[Edit] Calling ${EDIT_MODEL} with edit prompt: "${prompt}"`);

        const editPromptText = (() => {
            const parts = [`Redigera enligt dessa instruktioner: ${prompt}`];
            if (referenceBase64) {
                parts.push("Jag förser dig med två bilder.");
                parts.push("Image 1 (Subject): Detta är basbilden som ska redigeras.");
                parts.push("Image 2 (Style/Reference): Detta är referensbilden. Använd denna för visuella ledtrådar som stil, kläder, eller utseende beroende på instruktionen.");
                parts.push("Task: Applicera ändringarna beskrivna i instruktionen på Image 1, och använd Image 2 som inspiration där det är relevant.");
            } else {
                parts.push("Image 1 (Subject): Detta är basbilden som ska redigeras.");
            }
            const text = parts.join("\n");

            console.log(`[AI] Editing image with Gemini:
- User Prompt: ${prompt}
- Reference: ${referenceBase64 ? "Yes" : "No"}
- Full Instructions: ${text}`);
            return text;
        })();

        // SDK types currently miss image response modalities for this preview model.
        const result = (await ai.models.generateContent({
            model: EDIT_MODEL,
            contents: [
                {
                    role: "user",
                    parts: [
                        { inlineData: { data: base64Image, mimeType: "image/png" } },
                        ...(referenceBase64
                            ? [{ inlineData: { data: referenceBase64, mimeType: "image/png" } }]
                            : []),
                        { text: editPromptText }
                    ]
                }
            ],
            config: {
                responseModalities: ["TEXT", "IMAGE"],
            }
        })) as GeminiGenerateContentResult;

        const parts = result.candidates?.[0]?.content?.parts;
        const imagePart = parts?.find((part) => Boolean(part.inlineData?.data));

        if (!imagePart || !imagePart.inlineData?.data) {
            console.error("No image returned from editing model. Response:", JSON.stringify(result, null, 2));
            return NextResponse.json(
                { error: "Image editing failed. No image returned. The model might have prioritized a text response or filtered the image." },
                { status: 500 }
            );
        }

        const editedImageBytes = imagePart.inlineData.data;

        // 3. Upload to Supabase
        const bytes = Buffer.from(editedImageBytes, "base64");
        const blob = new Blob([bytes], { type: "image/png" });
        const createdAt = new Date().toISOString();
        const storagePath = `coloring-books/${bookId}/image-${index}/${Date.now()}-${EDIT_MODEL}.png`;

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
            .createSignedUrl(storagePath, 60 * 60 * 24 * 365); // 1 year

        if (signedUrlError || !signedUrlData) {
            return NextResponse.json(
                { error: "Failed to generate signed URL." },
                { status: 500 }
            );
        }

        return NextResponse.json({
            imageUrl: signedUrlData.signedUrl,
            storagePath,
            createdAt,
            prompt: `[Edit: ${prompt}]`,
            model: EDIT_MODEL,
        });

    } catch (error) {
        console.error("Image editing error:", error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : String(error) },
            { status: 500 }
        );
    }
}
