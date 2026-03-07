export const ORGANIZATION_PROMPT_PLACEHOLDER = "{{organization}}";

export const DEFAULT_ORGANIZATION_PROMPT =
  `Provide a short description and context of the club, and highlight any special motifs fans of the club may enjoy.

Include a short comparison of the club's fanbase size versus other clubs in the same country.

Use concrete indicators when possible (for example average attendance, membership, social media following, or national fan surveys), and say when data is approximate.

Research the club's existing merchandise for any topics or motifs children might enjoy. If the club has any mascots, call them out specifically and describe them in detail. Consider plushy toys in the merchandise sections mascots.

Prefer official sources, and return results in Swedish.

Always include a link to the official merchandise store, and specifically the posters if they have any.

Organization: {{organization}}`;

export const applyOrganizationPrompt = (
  template: string | null | undefined,
  organization: string
) => {
  const base = (template || DEFAULT_ORGANIZATION_PROMPT).trim();
  if (!base) {
    return `${DEFAULT_ORGANIZATION_PROMPT.replace(
      ORGANIZATION_PROMPT_PLACEHOLDER,
      organization
    )}`.trim();
  }
  if (base.includes(ORGANIZATION_PROMPT_PLACEHOLDER)) {
    return base.split(ORGANIZATION_PROMPT_PLACEHOLDER).join(organization).trim();
  }
  return `${base}\nOrganization: ${organization}`.trim();
};

export const buildOrganizationSearchQuery = (
  _template: string | null | undefined,
  organization: string
) =>
  `${organization} club fanbase size ranking in country average attendance membership social media following national comparison merchandise mascots`.trim();
