import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { fetchSentEmailActivity } from "@/app/lib/imapDrafts";
import { isMockMode } from "@/app/lib/mockMode";
import { getMockLeads } from "@/app/lib/mockLeads";

export async function GET() {
  if (isMockMode()) {
    const leads = [...getMockLeads()].sort((a, b) =>
      (b.created_at ?? "").localeCompare(a.created_at ?? "")
    );
    return NextResponse.json({ leads, sentEmailError: null });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase configuration." },
      { status: 500 }
    );
  }

  const { data, error } = await supabase
    .from("leads")
    .select(
      "id,created_at,name,role,company,location,email,linkedin_url,relevance_score,status,notes,phone,summary,replied"
    )

    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const leads = data || [];
  let sentEmailError: string | null = null;
  let sentEmailActivity: Record<string, string[]> = {};

  try {
    const emails = leads
      .map((lead) => lead.email)
      .filter((email): email is string => Boolean(email));
    const activity = await fetchSentEmailActivity(emails);
    sentEmailActivity = activity || {};
  } catch (err) {
    sentEmailError =
      err instanceof Error ? err.message : "Unable to load sent emails.";
  }

  const leadsWithSentEmails = leads.map((lead) => ({
    ...lead,
    sentEmails: lead.email && sentEmailActivity
      ? sentEmailActivity[lead.email.toLowerCase()] || []
      : [],
  }));

  return NextResponse.json({
    leads: leadsWithSentEmails,
    sentEmailError,
  });
}
