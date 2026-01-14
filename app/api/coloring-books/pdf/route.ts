import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const bookId = typeof body?.bookId === "string" ? body.bookId : "";
  const pdfBase64 = typeof body?.pdfBase64 === "string" ? body.pdfBase64 : "";

  if (!bookId || !pdfBase64) {
    return NextResponse.json(
      { error: "Missing book id or PDF content." },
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
