import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { isMockMode } from "@/app/lib/mockMode";

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => null);
        const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl : "";

        if (!imageUrl) {
            return NextResponse.json(
                { error: "Missing image URL." },
                { status: 400 }
            );
        }

        const geminiKey = process.env.GEMINI_API_KEY;
        if (!geminiKey) {
            return NextResponse.json(
                { error: "Missing GEMINI_API_KEY." },
                { status: 500 }
            );
        }

        let base64Image = "";
        let mimeType = "image/png";

        if (imageUrl.startsWith("data:")) {
            // Handle Data URL (e.g. from mock mode)
            const matches = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (!matches) {
                throw new Error("Invalid data URL format.");
            }
            mimeType = matches[1];
            base64Image = matches[2];
        } else {
            // Fetch remote image
            const imageResponse = await fetch(imageUrl);
            if (!imageResponse.ok) {
                throw new Error(`Failed to fetch image for description: ${imageResponse.statusText}`);
            }
            const arrayBuffer = await imageResponse.arrayBuffer();
            base64Image = Buffer.from(arrayBuffer).toString("base64");

            // Try to detect mime type from headers
            const contentType = imageResponse.headers.get("content-type");
            if (contentType) {
                mimeType = contentType;
            }
        }

        const ai = new GoogleGenAI({
            apiKey: geminiKey,
            apiVersion: "v1beta",
        });

        const prompt = `Describe this coloring book page illustration in a single, concise sentence in SWEDISH. 
Focus only on the SUBJECT and CONTENT (what is actually happening or shown). Do NOT mention the style (e.g., don't say it's line art or black and white).
Return only the sentence.`;

        console.log(`[AI] Describing image:
- System Prompt: ${prompt}
- Image URL: ${imageUrl.slice(0, 100)}${imageUrl.length > 100 ? "..." : ""}`);

        const result = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: [
                {
                    role: "user",
                    parts: [
                        { text: prompt },
                        {
                            inlineData: {
                                mimeType: mimeType.includes("svg") ? "image/png" : mimeType, // Gemini doesn't support SVG directly
                                data: base64Image,
                            },
                        },
                    ],
                },
            ],
        });

        const description = result.text?.trim() || "";

        return NextResponse.json({ prompt: description });
    } catch (error) {
        console.error("Describe image error detailed:", {
            message: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
            error
        });
        return NextResponse.json(
            { error: error instanceof Error ? error.message : String(error) },
            { status: 500 }
        );
    }
}
