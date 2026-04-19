import { expect, test } from "@playwright/test";

test("organization research can be refreshed in mock mode", async ({ page }) => {
  await page.goto("/organizations");

  const organizationCard = page
    .locator("div.rounded.border.border-slate-200.px-4.py-3.text-sm")
    .filter({
      hasText: "AIK Fotboll",
    })
    .first();

  await expect(organizationCard).toBeVisible();

  await organizationCard.getByRole("button", { name: "Run research" }).click();

  await expect(organizationCard).toContainText("Mock profile for AIK Fotboll.");
  await expect(organizationCard).toContainText("Club colors, mascots, and signature chants.");
});
