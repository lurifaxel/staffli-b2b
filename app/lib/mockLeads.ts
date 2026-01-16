import fs from "fs";
import path from "path";

export type MockLead = {
  id: number;
  created_at: string;
  name: string;
  role: string;
  company: string;
  location?: string | null;
  email: string | null;
  linkedin_url?: string | null;
  relevance_score?: number | null;
  status?: string | null;
  notes?: string | null;
  phone?: string | null;
  summary?: string | null;
  replied?: boolean | null;
  sentEmails: string[];
};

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


type ImportResult = {
  inserted: number;
  updated: number;
  skipped: number;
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
    lead[headerKey] = cleaned;
  });

  return lead;
};

const isBlank = (value: string | null | undefined) => {
  if (!value) {
    return true;
  }
  const trimmed = value.trim();
  return trimmed === "" || trimmed.toLowerCase() === "unknown";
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

const loadCsvLeads = (): MockLead[] => {
  try {
    const filePath = path.join(process.cwd(), "leads.csv");
    const csvText = fs.readFileSync(filePath, "utf8");
    const rows = parseCsv(csvText);
    if (rows.length < 2) {
      return [];
    }
    const headerMap = buildHeaderMap(rows[0]);
    const now = new Date();
    return rows.slice(1).map((row, index) => {
      const lead = toNormalizedLead(row, headerMap);
      const createdAt = new Date(now.getTime() - index * 60000).toISOString();
      return {
        id: index + 1,
        created_at: createdAt,
        name: lead.name ?? "Unknown",
        role: lead.role ?? "Role TBD",
        company: lead.company ?? "Company TBD",
        location: lead.location,
        email: lead.email ?? "",
        linkedin_url: lead.linkedin_url,
        notes: lead.notes,
        summary: lead.summary,
        phone: lead.phone,
        status: "new",
        relevance_score: null,
        replied: false,
        sentEmails: [],
      };

    });
  } catch {
    return [];
  }
};

const getStore = () => {
  const globalAny = globalThis as typeof globalThis & {
    __mockLeads?: MockLead[];
  };
  if (!globalAny.__mockLeads) {
    globalAny.__mockLeads = loadCsvLeads();
  }
  return globalAny.__mockLeads;
};

export const getMockLeads = () => getStore();

export const updateMockLeadSentEmails = (leadId: number, timestamp: string) => {
  const store = getStore();
  const lead = store.find((item) => item.id === leadId);
  if (!lead) {
    return;
  }
  lead.sentEmails = [...lead.sentEmails, timestamp].sort((a, b) =>
    a.localeCompare(b)
  );
};

export const importMockLeads = (csvText: string): ImportResult => {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return { inserted: 0, updated: 0, skipped: 0 };
  }
  const headerMap = buildHeaderMap(rows[0]);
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
    return { inserted: 0, updated: 0, skipped: 0 };
  }

  const store = getStore();
  const existingByEmail = new Map<string, MockLead>();
  const existingByKey = new Map<string, MockLead>();

  store.forEach((lead) => {
    if (lead.email) {
      existingByEmail.set(lead.email.toLowerCase(), lead);
    }
    const key = getLeadKey({
      name: lead.name,
      role: lead.role,
      company: lead.company,
      email: lead.email,
      linkedin_url: lead.linkedin_url ?? null,
      location: lead.location ?? null,
      notes: lead.notes ?? null,
      summary: lead.summary ?? null,
      phone: lead.phone ?? null,
    });

    if (key) {
      existingByKey.set(key, lead);
    }
  });

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  uniqueLeads.forEach((lead) => {
    const existing = lead.email
      ? existingByEmail.get(lead.email)
      : existingByKey.get(getLeadKey(lead) ?? "");

    if (!existing) {
      const id = store.length ? Math.max(...store.map((item) => item.id)) + 1 : 1;
      store.push({
        id,
        created_at: new Date().toISOString(),
        name: lead.name ?? "Unknown",
        role: lead.role ?? "Role TBD",
        company: lead.company ?? "Company TBD",
        location: lead.location,
        email: lead.email ?? "",
        linkedin_url: lead.linkedin_url,
        notes: lead.notes,
        summary: lead.summary,
        phone: lead.phone,
        status: "new",
        relevance_score: null,
        replied: false,
        sentEmails: [],
      });

      inserted += 1;
      return;
    }

    const updates: Partial<MockLead> = {};
    const fields: (keyof LeadImport)[] = [
      "name",
      "role",
      "company",
      "location",
      "email",
      "linkedin_url",
      "notes",
      "summary",
      "phone",
    ];


    fields.forEach((field) => {
      const incoming = lead[field];
      const current = existing[field] as string | null | undefined;
      if (!isBlank(current) || isBlank(incoming)) {
        return;
      }
      updates[field as keyof MockLead] = (incoming ?? undefined) as any;
    });


    if (Object.keys(updates).length === 0) {
      skipped += 1;
      return;
    }

    Object.assign(existing, updates);
    updated += 1;
  });

  return { inserted, updated, skipped };
};

export const findMockLead = (leadId: number) =>
  getStore().find((lead) => lead.id === leadId) ?? null;
