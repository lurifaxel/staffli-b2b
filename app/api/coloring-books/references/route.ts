import { createHash } from "crypto";
import { lookup } from "dns/promises";
import { isIP } from "net";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/app/lib/supabaseServer";
import { isMockMode } from "@/app/lib/mockMode";
import {
  deleteMockBookReference,
  findMockBookReferenceByFingerprint,
  findMockBookReferenceByUrl,
  insertMockBookReference,
  listMockBookReferences,
} from "@/app/lib/mockColoringBookReferences";

type ReferenceRow = {
  id: string;
  coloring_book_id: string;
  storage_path: string | null;
  public_url: string | null;
  source_type: "url" | "upload";
  source_url: string | null;
  filename: string | null;
  created_at: string;
};

type StoredImageVersion = {
  storagePath?: unknown;
};

type StoredBookPage = {
  versions?: unknown;
};

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
]);

const isBlockedIpAddress = (ip: string) => {
  const normalized = ip.toLowerCase().split("%")[0];

  if (normalized.startsWith("::ffff:")) {
    return isBlockedIpAddress(normalized.slice(7));
  }

  if (isIP(normalized) === 4) {
    const octets = normalized.split(".").map((part) => Number(part));
    const [a, b] = octets;

    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }

  if (isIP(normalized) === 6) {
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fec0:")
    );
  }

  return false;
};

const normalizeUrl = (raw: string) => {
  const parsed = new URL(raw.trim());
  parsed.hash = "";
  parsed.searchParams.sort();
  return parsed.toString();
};

const assertSafeRemoteUrl = async (raw: string) => {
  const parsed = new URL(raw.trim());

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https image URLs are supported.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Image URLs cannot include credentials.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost")) {
    throw new Error("Image URL points to a blocked host.");
  }

  if (isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error("Image URL points to a blocked host.");
    }
    return normalizeUrl(parsed.toString());
  }

  const records = await lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some((record) => isBlockedIpAddress(record.address))) {
    throw new Error("Image URL points to a blocked host.");
  }

  return normalizeUrl(parsed.toString());
};

const filenameFromUrl = (url: string) => {
  try {
    const pathname = new URL(url).pathname;
    const lastSegment = pathname.split("/").filter(Boolean).pop();
    return lastSegment || "reference-image";
  } catch {
    return "reference-image";
  }
};

const extensionFromUrl = (url: string) => {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-zA-Z0-9]+)$/);
    return match?.[1]?.toLowerCase() || null;
  } catch {
    return null;
  }
};

const ensureBookExists = async (bookId: string) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { error: NextResponse.json({ error: "Supabase not configured." }, { status: 500 }) };
  }

  const { data: book } = await supabase
    .from("coloring_books")
    .select("id")
    .eq("id", bookId)
    .maybeSingle();

  if (!book) {
    return { error: NextResponse.json({ error: "Coloring book not found." }, { status: 404 }) };
  }

  return { supabase };
};

const isImageUrl = async (url: string) => {
  const safeUrl = await assertSafeRemoteUrl(url);
  const head = await fetch(safeUrl, { method: "HEAD" });
  const contentType = head.headers.get("content-type") || "";
  if (head.ok && contentType.startsWith("image/")) return true;

  const get = await fetch(safeUrl, {
    method: "GET",
    headers: { Range: "bytes=0-0" },
  });
  const getType = get.headers.get("content-type") || "";
  return get.ok && getType.startsWith("image/");
};

const storeRemoteReference = async (
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  bookId: string,
  normalizedUrl: string
) => {
  const safeUrl = await assertSafeRemoteUrl(normalizedUrl);
  const response = await fetch(safeUrl);
  if (!response.ok) {
    throw new Error(`Failed to download image URL (${response.status}).`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.startsWith("image/")) {
    throw new Error("URL does not point to an image.");
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  const fingerprint = createHash("sha256").update(bytes).digest("hex");
  const ext =
    IMAGE_EXTENSIONS[contentType] || extensionFromUrl(normalizedUrl) || "png";
  const storagePath = `coloring-books/${bookId}/references/${fingerprint}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("files")
    .upload(storagePath, bytes, { contentType, upsert: true });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  return {
    storagePath,
    fingerprint,
    filename: filenameFromUrl(safeUrl),
  };
};

const backfillStoredReference = async (
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  row: ReferenceRow
) => {
  if (row.storage_path || !row.source_url) {
    return row;
  }

  const normalizedUrl = normalizeUrl(row.source_url);
  const stored = await storeRemoteReference(
    supabase,
    row.coloring_book_id,
    normalizedUrl
  );

  const { data: updated, error } = await supabase
    .from("coloring_book_references")
    .update({
      storage_path: stored.storagePath,
      storage_fingerprint: stored.fingerprint,
      filename: row.filename || stored.filename,
      normalized_source_url: normalizedUrl,
      public_url: null,
    })
    .eq("id", row.id)
    .select("*")
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Failed to update stored reference.");
  }

  return updated as ReferenceRow;
};

const structureUsesStoragePath = (structure: unknown, storagePath: string) => {
  if (!Array.isArray(structure)) {
    return false;
  }

  return structure.some((page) => {
    const versions = (page as StoredBookPage)?.versions;
    if (!Array.isArray(versions)) {
      return false;
    }

    return versions.some(
      (version) => (version as StoredImageVersion)?.storagePath === storagePath
    );
  });
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const bookId = searchParams.get("bookId");
  if (!bookId) {
    return NextResponse.json({ error: "Missing bookId." }, { status: 400 });
  }

  if (isMockMode()) {
    return NextResponse.json({ references: listMockBookReferences(bookId) });
  }

  const checked = await ensureBookExists(bookId);
  if ("error" in checked) return checked.error;

  const { data, error } = await checked.supabase
    .from("coloring_book_references")
    .select("*")
    .eq("coloring_book_id", bookId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data || []) as ReferenceRow[];
  const references = await Promise.all(
    rows.map(async (originalRow) => {
      const row = await backfillStoredReference(checked.supabase, originalRow);
      if (row.storage_path) {
        const { data: signed } = await checked.supabase.storage
          .from("files")
          .createSignedUrl(row.storage_path, 60 * 60 * 24 * 365);
        return { ...row, resolved_url: signed?.signedUrl || null };
      }
      return { ...row, resolved_url: row.public_url };
    })
  );

  return NextResponse.json({ references });
}

export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body: { bookId?: unknown; urls?: unknown } | null = await req.json().catch(() => null);
    const bookId = typeof body?.bookId === "string" ? body.bookId : "";
    const urls = Array.isArray(body?.urls) ? body.urls.filter((item): item is string => typeof item === "string") : [];

    if (!bookId || urls.length === 0) {
      return NextResponse.json({ error: "Missing bookId or urls." }, { status: 400 });
    }

    if (isMockMode()) {
      const results = urls.map((url) => {
        try {
          const normalized = normalizeUrl(url);
          const duplicate = findMockBookReferenceByUrl(bookId, normalized);
          if (duplicate) {
            return { input: url, status: "duplicate", reference: duplicate };
          }

          const reference = insertMockBookReference({
            coloring_book_id: bookId,
            storage_path: `mock/coloring-books/${bookId}/references/${Date.now()}.url`,
            public_url: null,
            source_type: "url",
            source_url: normalized,
            normalized_source_url: normalized,
            storage_fingerprint: null,
            filename: filenameFromUrl(normalized),
            resolved_url: normalized,
          });

          return { input: url, status: "added", reference };
        } catch {
          return { input: url, status: "error", error: "Invalid URL." };
        }
      });

      return NextResponse.json({ results });
    }

    const checked = await ensureBookExists(bookId);
    if ("error" in checked) return checked.error;

    const results = await Promise.all(
      urls.map(async (url) => {
        try {
          const normalized = await assertSafeRemoteUrl(url);
          const validImage = await isImageUrl(normalized);
          if (!validImage) {
            return { input: url, status: "error", error: "URL is not a reachable image." };
          }

          const { data: duplicate } = await checked.supabase
            .from("coloring_book_references")
            .select("*")
            .eq("coloring_book_id", bookId)
            .eq("normalized_source_url", normalized)
            .maybeSingle();

          if (duplicate) {
            return { input: url, status: "duplicate", reference: duplicate };
          }

          const stored = await storeRemoteReference(
            checked.supabase,
            bookId,
            normalized
          );

          const { data: inserted, error } = await checked.supabase
            .from("coloring_book_references")
            .insert({
              coloring_book_id: bookId,
              source_type: "url",
              storage_path: stored.storagePath,
              storage_fingerprint: stored.fingerprint,
              filename: stored.filename,
              public_url: null,
              source_url: normalized,
              normalized_source_url: normalized,
            })
            .select("*")
            .single();

          if (error) {
            return { input: url, status: "error", error: error.message };
          }

          return { input: url, status: "added", reference: inserted };
        } catch {
          return { input: url, status: "error", error: "Invalid URL." };
        }
      })
    );

    return NextResponse.json({ results });
  }

  const formData = await req.formData();
  const bookId = formData.get("bookId");
  const files = formData.getAll("files").filter((item): item is File => item instanceof File);

  if (typeof bookId !== "string" || files.length === 0) {
    return NextResponse.json({ error: "Missing bookId or files." }, { status: 400 });
  }

  if (isMockMode()) {
    const results = await Promise.all(
      files.map(async (file) => {
        if (!file.type.startsWith("image/")) {
          return { name: file.name, status: "error", error: "Only image uploads are supported." };
        }

        const bytes = Buffer.from(await file.arrayBuffer());
        const fingerprint = createHash("sha256").update(bytes).digest("hex");
        const duplicate = findMockBookReferenceByFingerprint(bookId, fingerprint);
        if (duplicate) {
          return { name: file.name, status: "duplicate", reference: duplicate };
        }

        const dataUrl = `data:${file.type};base64,${bytes.toString("base64")}`;
        const reference = insertMockBookReference({
          coloring_book_id: bookId,
          storage_path: `mock/coloring-books/${bookId}/references/${fingerprint}`,
          public_url: null,
          source_type: "upload",
          source_url: null,
          normalized_source_url: null,
          storage_fingerprint: fingerprint,
          filename: file.name,
          resolved_url: dataUrl,
        });

        return { name: file.name, status: "added", reference };
      })
    );

    return NextResponse.json({ results });
  }

  const checked = await ensureBookExists(bookId);
  if ("error" in checked) return checked.error;

  const results = await Promise.all(
    files.map(async (file) => {
      if (!file.type.startsWith("image/")) {
        return { name: file.name, status: "error", error: "Only image uploads are supported." };
      }

      const bytes = Buffer.from(await file.arrayBuffer());
      const fingerprint = createHash("sha256").update(bytes).digest("hex");

      const { data: duplicate } = await checked.supabase
        .from("coloring_book_references")
        .select("*")
        .eq("coloring_book_id", bookId)
        .eq("storage_fingerprint", fingerprint)
        .maybeSingle();

      if (duplicate) {
        return { name: file.name, status: "duplicate", reference: duplicate };
      }

      const ext = IMAGE_EXTENSIONS[file.type] || "png";
      const storagePath = `coloring-books/${bookId}/references/${fingerprint}.${ext}`;

      const { error: uploadError } = await checked.supabase.storage
        .from("files")
        .upload(storagePath, bytes, { contentType: file.type, upsert: true });

      if (uploadError) {
        return { name: file.name, status: "error", error: uploadError.message };
      }

      const { data: inserted, error: insertError } = await checked.supabase
        .from("coloring_book_references")
        .insert({
          coloring_book_id: bookId,
          source_type: "upload",
          storage_path: storagePath,
          storage_fingerprint: fingerprint,
          filename: file.name,
        })
        .select("*")
        .single();

      if (insertError) {
        return { name: file.name, status: "error", error: insertError.message };
      }

      return { name: file.name, status: "added", reference: inserted };
    })
  );

  return NextResponse.json({ results });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const bookId = typeof body?.bookId === "string" ? body.bookId : "";
  const referenceId = typeof body?.referenceId === "string" ? body.referenceId : "";

  if (!bookId || !referenceId) {
    return NextResponse.json({ error: "Missing bookId or referenceId." }, { status: 400 });
  }

  if (isMockMode()) {
    const deleted = deleteMockBookReference(bookId, referenceId);
    if (!deleted) {
      return NextResponse.json({ error: "Reference not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  }

  const checked = await ensureBookExists(bookId);
  if ("error" in checked) return checked.error;

  const { data: reference } = await checked.supabase
    .from("coloring_book_references")
    .select("*")
    .eq("id", referenceId)
    .eq("coloring_book_id", bookId)
    .maybeSingle();

  if (!reference) {
    return NextResponse.json({ error: "Reference not found." }, { status: 404 });
  }

  let storagePathStillUsed = false;
  if (reference.storage_path) {
    const { data: book, error: bookError } = await checked.supabase
      .from("coloring_books")
      .select("structure")
      .eq("id", bookId)
      .maybeSingle();

    if (bookError) {
      return NextResponse.json({ error: bookError.message }, { status: 500 });
    }

    storagePathStillUsed = structureUsesStoragePath(
      book?.structure,
      reference.storage_path
    );
  }

  const { error } = await checked.supabase
    .from("coloring_book_references")
    .delete()
    .eq("id", referenceId)
    .eq("coloring_book_id", bookId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (reference.storage_path && !storagePathStillUsed) {
    const { error: removeError } = await checked.supabase.storage
      .from("files")
      .remove([reference.storage_path]);

    if (removeError) {
      return NextResponse.json({ error: removeError.message }, { status: 500 });
    }
  }

  return NextResponse.json({ success: true });
}
