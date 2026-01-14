import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { appendSentToImap } from "@/app/lib/imapDrafts";
import { isMockMode } from "@/app/lib/mockMode";
import { findMockLead, updateMockLeadSentEmails } from "@/app/lib/mockLeads";

type SendRequest = {
  leadId?: number;
  subject?: string;
  text?: string;
  html?: string;
};

export async function POST(request: Request) {
  let payload: SendRequest;
  try {
    payload = (await request.json()) as SendRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const leadId = Number(payload?.leadId);
  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  if (isMockMode()) {
    const lead = findMockLead(leadId);
    if (!lead?.email) {
      return NextResponse.json(
        { error: "Lead is missing an email address." },
        { status: 400 }
      );
    }
    updateMockLeadSentEmails(leadId, new Date().toISOString());
    return NextResponse.json({ recipient: lead.email });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase configuration." },
      { status: 500 }
    );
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
    await appendSentToImap(
      {
        name: lead.name,
        company: lead.company,
        email: lead.email,
      },
      payload.subject !== undefined ||
      payload.text !== undefined ||
      payload.html !== undefined
        ? {
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          }
        : undefined
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Send failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ recipient: lead.email });
}
