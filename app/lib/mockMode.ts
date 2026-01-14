export const isMockMode = () => process.env.MOCK_MODE === "true";

export const isMockModeEnabled = () =>
  process.env.NEXT_PUBLIC_MOCK_MODE === "true" || isMockMode();
