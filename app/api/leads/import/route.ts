import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";
import { importMockLeads } from "@/app/lib/mockLeads";
import { extractLinkedInUrl } from "@/app/lib/linkedin";

type LeadImport = {
  name: string | null;
  role: string | null;
  company: string | null;
  location: string | null;
  email: string | null;
  linkedin_url: string | null;
  notes: string | null;
  summary: string | null;
  phone: string | null;
};


type ExistingLead = LeadImport & { id: number };

type CsvImportPayload = {
  csvText?: string;
};

const HEADER_ALIASES: Record<keyof LeadImport, string[]> = {
  name: ["name", "full_name"],
  role: ["role", "title", "job_title"],
  company: ["company", "organization", "company_name"],
  location: ["location", "city", "address"],
  email: ["email", "email_address"],
  linkedin_url: ["linkedin_url", "linkedin", "linkedin_profile"],
  notes: ["notes", "note"],
  summary: ["summary", "about", "description"],
  phone: ["phone", "phone_number", "mobile"],
};


const normalizeHeader = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");

const parseCsv = (text: string) => {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if ((char === "," || char === "\n" || char === "\r") && !inQuotes) {
      row.push(current);
      current = "";

      if (char === "\n" || char === "\r") {
        if (char === "\r" && text[i + 1] === "\n") {
          i += 1;
        }
        if (row.some((value) => value.trim() !== "")) {
          rows.push(row);
        }
        row = [];
      }
      continue;
    }

    current += char;
  }

  if (current.length || row.length) {
    row.push(current);
    if (row.some((value) => value.trim() !== "")) {
      rows.push(row);
    }
  }

  return rows;
};

const isBlank = (value: string | null | undefined) => {
  if (!value) {
    return true;
  }
  const trimmed = value.trim();
  return trimmed === "" || trimmed.toLowerCase() === "unknown";
};

const toNormalizedLead = (
  row: string[],
  headerMap: Record<number, keyof LeadImport>
): LeadImport => {
  const lead: LeadImport = {
    name: null,
    role: null,
    company: null,
    location: null,
    email: null,
    linkedin_url: null,
    notes: null,
    summary: null,
    phone: null,
  };


  row.forEach((value, index) => {
    const headerKey = headerMap[index];
    if (!headerKey) {
      return;
    }
    const cleaned = value.trim();
    if (!cleaned) {
      return;
    }
    if (headerKey === "email") {
      lead.email = cleaned.toLowerCase();
      return;
    }
    if (headerKey === "linkedin_url") {
      lead.linkedin_url = extractLinkedInUrl(cleaned);
      return;
    }
    lead[headerKey] = cleaned;
  });

  return lead;
};

const buildHeaderMap = (headers: string[]) => {
  const normalizedHeaders = headers.map(normalizeHeader);
  const headerMap: Record<number, keyof LeadImport> = {};

  normalizedHeaders.forEach((header, index) => {
    (Object.keys(HEADER_ALIASES) as (keyof LeadImport)[]).forEach((key) => {
      if (HEADER_ALIASES[key].includes(header)) {
        headerMap[index] = key;
      }
    });
  });

  return headerMap;
};

const getLeadKey = (lead: LeadImport) => {
  if (lead.email) {
    return `email:${lead.email}`;
  }
  const name = lead.name?.toLowerCase().trim() ?? "";
  const company = lead.company?.toLowerCase().trim() ?? "";
  if (!name && !company) {
    return null;
  }
  return `name:${name}::${company}`;
};

export async function POST(request: Request) {
  let payload: CsvImportPayload;
  try {
    payload = (await request.json()) as CsvImportPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const csvText = payload?.csvText?.trim();
  if (!csvText) {
    return NextResponse.json({ error: "CSV content is required." }, { status: 400 });
  }

  if (isMockMode()) {
    const result = importMockLeads(csvText);
    return NextResponse.json(result);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase configuration." },
      { status: 500 }
    );
  }

  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return NextResponse.json({ error: "CSV must include a header row." }, { status: 400 });
  }

  const headers = rows[0];
  const headerMap = buildHeaderMap(headers);
  const leads = rows.slice(1).map((row) => toNormalizedLead(row, headerMap));

  const uniqueLeads: LeadImport[] = [];
  const seenKeys = new Set<string>();

  leads.forEach((lead) => {
    const key = getLeadKey(lead);
    if (!key) {
      return;
    }
    if (seenKeys.has(key)) {
      return;
    }
    seenKeys.add(key);
    uniqueLeads.push(lead);
  });

  if (!uniqueLeads.length) {
    return NextResponse.json({ inserted: 0, updated: 0, skipped: 0 });
  }

  const emails = uniqueLeads
    .map((lead) => lead.email)
    .filter((email): email is string => Boolean(email));
  const names = uniqueLeads
    .map((lead) => lead.name)
    .filter((name): name is string => Boolean(name));
  const companies = uniqueLeads
    .map((lead) => lead.company)
    .filter((company): company is string => Boolean(company));

  const existingLeads: ExistingLead[] = [];

  if (emails.length) {
    const { data } = await supabase
      .from("leads")
      .select("id,name,role,company,location,email,linkedin_url,notes,summary,phone")
      .in("email", emails);

    if (data) {
      existingLeads.push(...(data as ExistingLead[]));
    }
  }

  if (names.length && companies.length) {
    const { data } = await supabase
      .from("leads")
      .select("id,name,role,company,location,email,linkedin_url,notes,summary,phone")
      .in("name", names)
      .in("company", companies);

    if (data) {
      existingLeads.push(...(data as ExistingLead[]));
    }
  }

  const existingByEmail = new Map<string, ExistingLead>();
  const existingByKey = new Map<string, ExistingLead>();

  existingLeads.forEach((lead) => {
    if (!lead.id) {
      return;
    }
    if (lead.email) {
      existingByEmail.set(lead.email.toLowerCase(), lead);
    }
    const key = getLeadKey(lead);
    if (key) {
      existingByKey.set(key, lead);
    }
  });

  const updatesById = new Map<number, Partial<LeadImport>>();
  const inserts: LeadImport[] = [];
  let skipped = 0;

  uniqueLeads.forEach((lead) => {
    const existing = lead.email
      ? existingByEmail.get(lead.email)
      : existingByKey.get(getLeadKey(lead) ?? "");

    if (!existing) {
      inserts.push(lead);
      return;
    }

    const update: Partial<LeadImport> = {};
    (Object.keys(lead) as (keyof LeadImport)[]).forEach((field) => {
      const incoming = lead[field];
      const current = existing[field];
      if (!isBlank(current) || isBlank(incoming)) {
        return;
      }
      update[field] = incoming;
    });

    if (Object.keys(update).length === 0) {
      skipped += 1;
      return;
    }

    const prior = updatesById.get(existing.id) ?? {};
    updatesById.set(existing.id, { ...prior, ...update });
  });

  if (inserts.length) {
    const { error } = await supabase.from("leads").insert(
      inserts.map((lead) => ({
        name: lead.name,
        role: lead.role,
        company: lead.company,
        location: lead.location,
        email: lead.email,
        linkedin_url: lead.linkedin_url,
        notes: lead.notes,
        summary: lead.summary,
        phone: lead.phone,
      }))

    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  const updateEntries = Array.from(updatesById.entries());
  if (updateEntries.length) {
    const updateResults = await Promise.all(
      updateEntries.map(([id, update]) =>
        supabase.from("leads").update(update).eq("id", id)
      )
    );

    const updateError = updateResults.find((result) => result.error);
    if (updateError?.error) {
      return NextResponse.json(
        { error: updateError.error.message },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({
    inserted: inserts.length,
    updated: updateEntries.length,
    skipped,
  });
}
