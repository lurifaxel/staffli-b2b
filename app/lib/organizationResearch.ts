export const ORGANIZATION_PROMPT_PLACEHOLDER = "{{organization}}";

export const DEFAULT_ORGANIZATION_PROMPT =
  "Provide a short description and context of the club, and highlight any special motifs fans of the club may enjoy.\nOrganization: {{organization}}";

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
  template: string | null | undefined,
  organization: string
) => applyOrganizationPrompt(template, organization).replace(/\s+/g, " ").trim();
