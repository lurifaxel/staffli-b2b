export const extractLinkedInUrl = (value?: string | null) => {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const candidates: string[] = [];
  candidates.push(trimmed);

  const markdownLinkRegex = /\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/gi;
  for (const match of trimmed.matchAll(markdownLinkRegex)) {
    if (match[1]) {
      candidates.push(match[1]);
    }
  }

  const plainUrlRegex = /(https?:\/\/[^\s)\]]+)/gi;
  for (const match of trimmed.matchAll(plainUrlRegex)) {
    if (match[1]) {
      candidates.push(match[1]);
    }
  }

  const linkedInPathRegex = /(linkedin\.com\/[^\s)\]]+)/gi;
  for (const match of trimmed.matchAll(linkedInPathRegex)) {
    if (match[1]) {
      candidates.push(`https://${match[1]}`);
    }
  }

  for (const candidate of candidates) {
    const cleaned = candidate.replace(/[),.;]+$/, "").trim();
    const withProtocol = /^https?:\/\//i.test(cleaned)
      ? cleaned
      : cleaned.toLowerCase().startsWith("www.")
        ? `https://${cleaned}`
        : cleaned.toLowerCase().startsWith("linkedin.com/")
          ? `https://${cleaned}`
          : null;

    if (!withProtocol) {
      continue;
    }

    try {
      const parsed = new URL(withProtocol);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
        return parsed.toString();
      }
    } catch {
      continue;
    }
  }

  return null;
};
