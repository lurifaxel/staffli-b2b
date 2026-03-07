import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";
import { getMockLeads } from "@/app/lib/mockLeads";
import { fetchReplyActivity } from "@/app/lib/imapDrafts";

export async function GET() {
  if (isMockMode()) {
    const leads = [...getMockLeads()].sort((a, b) =>
      (b.created_at ?? "").localeCompare(a.created_at ?? "")
    );
    return NextResponse.json({ leads });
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

  const leadsWithSentEmails = (data || []).map((lead) => ({
    ...lead,
    sentEmails: [],
  }));

  const emails = Array.from(
    new Set(
      leadsWithSentEmails
        .map((lead) =>
          typeof lead.email === "string" ? lead.email.toLowerCase().trim() : ""
        )
        .filter((email) => email.length > 0)
    )
  );

  if (!emails.length) {
    return NextResponse.json({ leads: leadsWithSentEmails });
  }

  try {
    const replyActivity = await fetchReplyActivity(emails);
    const leadIdsToMarkReplied: number[] = [];

    const leadsWithReplyActivity = leadsWithSentEmails.map((lead) => {
      const email = lead.email?.toLowerCase().trim();
      if (!email) {
        return lead;
      }

      const hasReplies = Boolean(replyActivity[email]?.length);
      if (!lead.replied && hasReplies && typeof lead.id === "number") {
        leadIdsToMarkReplied.push(lead.id);
      }

      return {
        ...lead,
        replied: lead.replied || hasReplies,
      };
    });

    if (leadIdsToMarkReplied.length) {
      const { error: updateError } = await supabase
        .from("leads")
        .update({ replied: true })
        .in("id", leadIdsToMarkReplied)
        .eq("replied", false);

      if (updateError) {
        console.error("Failed to persist replied status:", updateError);
      }
    }

    return NextResponse.json({ leads: leadsWithReplyActivity });
  } catch (err) {
    console.error("Reply activity lookup failed:", err);
  }

  return NextResponse.json({ leads: leadsWithSentEmails });
}
