export type MockBookReference = {
  id: string;
  coloring_book_id: string;
  storage_path: string | null;
  public_url: string | null;
  source_type: "url" | "upload";
  source_url: string | null;
  normalized_source_url: string | null;
  storage_fingerprint: string | null;
  filename: string | null;
  created_at: string;
  resolved_url: string | null;
};

const getStore = () => {
  const globalAny = globalThis as typeof globalThis & {
    __mockColoringBookReferences?: MockBookReference[];
  };

  if (!globalAny.__mockColoringBookReferences) {
    globalAny.__mockColoringBookReferences = [];
  }

  return globalAny.__mockColoringBookReferences;
};

export const listMockBookReferences = (bookId: string) =>
  getStore()
    .filter((item) => item.coloring_book_id === bookId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

export const findMockBookReferenceByUrl = (
  bookId: string,
  normalizedUrl: string
) =>
  getStore().find(
    (item) =>
      item.coloring_book_id === bookId &&
      item.normalized_source_url === normalizedUrl
  ) || null;

export const findMockBookReferenceByFingerprint = (
  bookId: string,
  fingerprint: string
) =>
  getStore().find(
    (item) =>
      item.coloring_book_id === bookId &&
      item.storage_fingerprint === fingerprint
  ) || null;

export const insertMockBookReference = (
  reference: Omit<MockBookReference, "id" | "created_at">
) => {
  const record: MockBookReference = {
    ...reference,
    id: globalThis.crypto?.randomUUID?.() || `mock-ref-${Date.now()}`,
    created_at: new Date().toISOString(),
  };
  const store = getStore();
  store.unshift(record);
  return record;
};

export const deleteMockBookReference = (bookId: string, referenceId: string) => {
  const store = getStore();
  const index = store.findIndex(
    (item) => item.coloring_book_id === bookId && item.id === referenceId
  );

  if (index === -1) {
    return false;
  }

  store.splice(index, 1);
  return true;
};
