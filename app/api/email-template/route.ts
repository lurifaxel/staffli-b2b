import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { buildDraftTemplate } from "@/app/lib/imapDrafts";
import { isMockMode } from "@/app/lib/mockMode";
import { findMockLead } from "@/app/lib/mockLeads";

type TemplateRequest = {
  leadId?: number;
};


export async function POST(request: Request) {
  let payload: TemplateRequest;
  try {
    payload = (await request.json()) as TemplateRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const leadId = Number(payload?.leadId);
  if (!leadId || Number.isNaN(leadId)) {
    return NextResponse.json({ error: "Missing lead id." }, { status: 400 });
  }

  if (isMockMode()) {
    const lead = findMockLead(leadId);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    }
    const template = buildDraftTemplate({
      name: lead.name,
      company: lead.company,
      email: lead.email ?? "",
    });
    return NextResponse.json({
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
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

  const template = buildDraftTemplate({
    name: lead.name,
    company: lead.company,
    email: lead.email ?? "",
  });

  return NextResponse.json({
    subject: template.subject,
    text: template.text,
    html: template.html,
  });
}
