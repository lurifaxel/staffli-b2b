import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

export async function POST(req: Request) {
    try {
        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        const bookId = formData.get("bookId") as string | null;
        const index = formData.get("index") as string | null;
        const prompt = (formData.get("prompt") as string | null) || "Uploaded image";

        if (!file || !bookId || index === null) {
            return NextResponse.json(
                { error: "Missing file, bookId, or index." },
                { status: 400 }
            );
        }

        const indexNum = Number(index);
        if (Number.isNaN(indexNum)) {
            return NextResponse.json(
                { error: "Invalid index." },
                { status: 400 }
            );
        }

        const type = file.type;
        const extension = type === "image/png" ? "png" : type === "image/jpeg" ? "jpg" : type === "image/svg+xml" ? "svg" : "png";

        if (isMockMode()) {
            const createdAt = new Date().toISOString();
            const storagePath = `mock/coloring-books/${bookId}/image-${indexNum}/${Date.now()}-upload.${extension}`;
            // In mock mode, we'll just return a data URL if possible, or a placeholder
            // For now, let's assume we can read the file as a data URL in the client
            // and this API just returns success metadata.
            return NextResponse.json({
                imageUrl: "", // Client will handle preview for mock mode upload or we could return a placeholder
                storagePath,
                createdAt,
                prompt,
                model: "upload",
            });
        }

        const supabase = getSupabaseAdmin();
        if (!supabase) {
            return NextResponse.json(
                { error: "Supabase is not configured." },
                { status: 500 }
            );
        }

        const createdAt = new Date().toISOString();
        const storagePath = `coloring-books/${bookId}/image-${indexNum}/${Date.now()}-upload.${extension}`;

        const arrayBuffer = await file.arrayBuffer();
        const { error: uploadError } = await supabase.storage
            .from("files")
            .upload(storagePath, arrayBuffer, {
                contentType: type,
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
            model: "upload",
        });
    } catch (error) {
        console.error("Image upload error:", error);
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "An unexpected error occurred during image upload.",
            },
            { status: 500 }
        );
    }
}
