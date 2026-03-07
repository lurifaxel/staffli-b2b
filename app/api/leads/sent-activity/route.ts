import { NextResponse } from "next/server";
import { fetchSentEmailActivity } from "@/app/lib/imapDrafts";
import { isMockMode } from "@/app/lib/mockMode";

type SentActivityRequest = {
  emails?: string[];
};

type CacheEntry = {
  sentEmails: string[];
  expiresAt: number;
};

const CACHE_TTL_MS = 15 * 60 * 1000;
const sentActivityCache = new Map<string, CacheEntry>();

const normalizeEmails = (emails: unknown) => {
  if (!Array.isArray(emails)) {
    return [];
  }

  return Array.from(
    new Set(
      emails
        .map((email) =>
          typeof email === "string" ? email.toLowerCase().trim() : ""
        )
        .filter((email) => email.length > 0)
    )
  );
};

export async function POST(request: Request) {
  let payload: SentActivityRequest;
  try {
    payload = (await request.json()) as SentActivityRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const emails = normalizeEmails(payload?.emails);
  if (!emails.length || isMockMode()) {
    return NextResponse.json({ activity: {}, sentEmailError: null });
  }

  const now = Date.now();
  const activity: Record<string, string[]> = {};
  const uncachedEmails: string[] = [];

  for (const email of emails) {
    const cached = sentActivityCache.get(email);
    if (cached && cached.expiresAt > now) {
      activity[email] = cached.sentEmails;
      continue;
    }
    uncachedEmails.push(email);
  }

  let sentEmailError: string | null = null;

  if (uncachedEmails.length) {
    try {
      const fetched = await fetchSentEmailActivity(uncachedEmails);
      for (const email of uncachedEmails) {
        const sentEmails = fetched[email] || [];
        sentActivityCache.set(email, {
          sentEmails,
          expiresAt: now + CACHE_TTL_MS,
        });
        activity[email] = sentEmails;
      }
    } catch (err) {
      sentEmailError =
        err instanceof Error ? err.message : "Unable to load sent emails.";
      for (const email of uncachedEmails) {
        activity[email] = [];
      }
    }
  }

  return NextResponse.json({ activity, sentEmailError });
}
