import { expect, test } from "@playwright/test";

const firstLeadEmail = "niklas.johansson@aikfotboll.se";

test("lead email workflow works in mock mode", async ({ page }) => {
  await page.goto("/leads");

  const leadCard = page.locator("article").filter({ hasText: firstLeadEmail }).first();

  await expect(leadCard).toContainText("AIK Fotboll");
  await expect(leadCard).toContainText("Not sent");

  await leadCard.getByRole("button", { name: "Preview & edit" }).click();

  await expect(page.getByRole("heading", { name: "Email draft" })).toBeVisible();
  await expect(page.getByLabel("Subject")).not.toHaveValue("");

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(`Draft created for ${firstLeadEmail}.`)).toBeVisible();

  await page.getByRole("button", { name: "Send email" }).click();
  await expect(page.getByText(`Email sent to ${firstLeadEmail}.`)).toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Email draft" })).not.toBeVisible();
  await expect(leadCard).toContainText("(1 total)");
});
