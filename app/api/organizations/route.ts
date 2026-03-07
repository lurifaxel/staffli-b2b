import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { getMockLeads } from "@/app/lib/mockLeads";
import { isMockMode } from "@/app/lib/mockMode";

type Organization = {
  name: string;
  description?: string | null;
  fanbaseComparison?: string | null;
  fanMotifs?: string | null;
  content?: string | null;
  sources?: { title: string; url: string }[];
  updatedAt?: string | null;
};

type OrganizationsResponse = {
  organizations: Organization[];
};

const normalizeName = (value: string) => value.trim().toLowerCase();

export async function GET() {
  if (isMockMode()) {
    const uniqueCompanies = Array.from(
      new Set(
        getMockLeads()
          .map((lead) => (lead.company || "").trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));

    const payload: OrganizationsResponse = {
      organizations: uniqueCompanies.map((name) => ({ name })),
    };
    return NextResponse.json(payload);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const { data: leadRows, error: leadError } = await supabase
    .from("leads")
    .select("company")
    .not("company", "is", null);

  if (leadError) {
    return NextResponse.json({ error: leadError.message }, { status: 500 });
  }

  const uniqueCompanies = Array.from(
    new Set(
      (leadRows || [])
        .map((row) => (row?.company || "").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const { data: orgRows, error: orgError } = await supabase
    .from("organizations")
    .select("name,description,fanbase_comparison,fan_motifs,content,sources,updated_at");

  if (orgError) {
    return NextResponse.json({ error: orgError.message }, { status: 500 });
  }

  const orgMap = new Map(
    (orgRows || []).map((org) => [normalizeName(org.name), org])
  );

  const organizations: Organization[] = uniqueCompanies.map((name) => {
    const existing = orgMap.get(normalizeName(name));
    return {
      name,
      description: existing?.description ?? null,
      fanbaseComparison: existing?.fanbase_comparison ?? null,
      fanMotifs: existing?.fan_motifs ?? null,
      content: existing?.content ?? null,
      sources: Array.isArray(existing?.sources) ? existing?.sources : [],
      updatedAt: existing?.updated_at ?? null,
    };
  });

  const payload: OrganizationsResponse = { organizations };
  return NextResponse.json(payload);
}

export async function PUT(req: Request) {
  if (isMockMode()) {
    return NextResponse.json({ success: true });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => null);
  const { name, description, fanbaseComparison, fanMotifs, content } = body || {};

  if (!name) {
    return NextResponse.json(
      { error: "Missing organization name." },
      { status: 400 }
    );
  }

  const { error } = await supabase.from("organizations").upsert(
    {
        name,
        description: description || null,
        fanbase_comparison: fanbaseComparison || null,
        fan_motifs: fanMotifs || null,
        content: content || null,
        updated_at: new Date().toISOString(),
    },
    { onConflict: "name" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
