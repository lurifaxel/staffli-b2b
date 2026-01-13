import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { appendDraftToImap } from "@/app/lib/imapDrafts";

type DraftRequest = {
  leadId?: number;
};

export async function POST(request: Request) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase configuration." },
      { status: 500 }
    );
  }

  let payload: DraftRequest;
  try {
    payload = (await request.json()) as DraftRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const leadId = Number(payload?.leadId);
  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  const { data: lead, error } = await supabase
    .from("leads")
    .select("id,name,company,email")
    .eq("id", leadId)
    .single();

  if (error || !lead) {
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }

  if (!lead.email) {
    return NextResponse.json(
      { error: "Lead is missing an email address." },
      { status: 400 }
    );
  }

  const missingImap = ["IMAP_USER", "IMAP_PASSWORD", "IMAP_HOST", "IMAP_PORT"]
    .filter((key) => !process.env[key]);
  if (missingImap.length) {
    return NextResponse.json(
      { error: `Missing IMAP configuration: ${missingImap.join(", ")}.` },
      { status: 500 }
    );
  }

  try {
    await appendDraftToImap({
      name: lead.name,
      company: lead.company,
      email: lead.email,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Draft failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ recipient: lead.email });
}
