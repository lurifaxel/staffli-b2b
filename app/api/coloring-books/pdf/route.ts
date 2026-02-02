import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

export async function POST(req: Request) {
  let body;
  try {
    body = await req.json();
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to parse request JSON. The PDF might be too large for the current server configuration." },
      { status: 400 }
    );
  }

  const bookId = typeof body?.bookId === "string" ? body.bookId : "";
  const pdfBase64 = typeof body?.pdfBase64 === "string" ? body.pdfBase64 : "";

  if (!bookId) {
    return NextResponse.json(
      { error: "Missing bookId in request." },
      { status: 400 }
    );
  }

  if (!pdfBase64) {
    return NextResponse.json(
      { error: "Missing pdfBase64 content in request." },
      { status: 400 }
    );
  }

  if (isMockMode()) {
    return NextResponse.json({
      storagePath: `mock/coloring-books/${bookId}/book.pdf`,
      publicUrl: "",
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const bytes = Buffer.from(pdfBase64, "base64");
  const blob = new Blob([bytes], { type: "application/pdf" });
  const storagePath = `coloring-books/${bookId}/book-${Date.now()}.pdf`;

  const { error: uploadError } = await supabase.storage
    .from("files")
    .upload(storagePath, blob, {
      contentType: "application/pdf",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: publicUrlData } = supabase.storage
    .from("files")
    .getPublicUrl(storagePath);

  return NextResponse.json({
    storagePath,
    publicUrl: publicUrlData.publicUrl,
  });
}
