const DEFAULT_WHITELIST = ["axel.norell@gmail.com"];

export function getEmailWhitelist(): Set<string> {
  const configured = process.env.AUTH_WHITELIST?.split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  const emails =
    configured && configured.length > 0 ? configured : DEFAULT_WHITELIST;

  return new Set(emails);
}

export function isEmailAllowed(email?: string | null): boolean {
  if (process.env.BYPASS_AUTH === "true") {
    return true;
  }

  if (!email) {
    return false;
  }

  return getEmailWhitelist().has(email.toLowerCase());
}
