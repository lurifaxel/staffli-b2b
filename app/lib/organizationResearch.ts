export const ORGANIZATION_PROMPT_PLACEHOLDER = "{{organization}}";

export const DEFAULT_ORGANIZATION_PROMPT =
  `Provide a short description and context of the club, and highlight any special motifs fans of the club may enjoy.

Research the club's existing merchandise for any topics or motifs children might enjoy. If the club has any mascots, call them out specifically and describe them in detail.

Pay special attention to plushy toys in the merchandise section and describe them like mascots.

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
) => `${organization} club description context motifs mascots merchandise`.trim();
