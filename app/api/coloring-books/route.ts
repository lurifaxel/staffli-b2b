import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const organization = searchParams.get("organization");
    const leadId = searchParams.get("leadId");

    const id = searchParams.get("id");

    if (isMockMode()) {
        return NextResponse.json({ books: [] });
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
        return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
    }

    let query = supabase.from("coloring_books").select("*");

    if (id) {
        query = query.eq("id", id);
    } else if (leadId) {
        query = query.eq("lead_id", leadId);
    } else if (organization) {
        query = query.eq("organization", organization);
    } else {
        return NextResponse.json({ error: "Missing criteria" }, { status: 400 });
    }

    const { data, error } = await query.order("updated_at", { ascending: false });

    const books = (data || []).map(book => ({
        ...book,
        theme_prompt: book.theme_prompt || book.seed_prompt
    }));

    return NextResponse.json({ books });

}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { id, organization, leadId, themePrompt, stylePrompt, structure } = body;

        if (!id || !organization) {
            return NextResponse.json({ error: "Missing id or organization" }, { status: 400 });
        }

        if (isMockMode()) {
            return NextResponse.json({ success: true, mock: true });
        }

        const supabase = getSupabaseAdmin();
        if (!supabase) {
            return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
        }

        const { data, error } = await supabase.from("coloring_books").upsert({
            id,
            organization,
            lead_id: leadId || null,
            theme_prompt: themePrompt,
            style_prompt: stylePrompt,
            structure,
            updated_at: new Date().toISOString()
        }).select().single();


        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ success: true, book: data });
    } catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : "Internal error" }, { status: 500 });
    }
}
