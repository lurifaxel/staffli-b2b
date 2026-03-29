import { expect, test } from "@playwright/test";

test("coloring book prompts can be generated and saved in mock mode", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await page.goto("/coloring-books?leadId=1&company=AIK%20Fotboll");

  await expect(page.getByLabel("Organization name")).toHaveValue("AIK Fotboll");
  await expect(page.getByText("Linked to lead #1.")).toBeVisible();

  await page.getByRole("button", { name: "Generate 24 prompts" }).click();

  await expect(
    page.getByText("Prompts ready. You can reorder before generating."),
  ).toBeVisible();
  await expect(page.locator('[id^="page-card-"]')).toHaveCount(24);

  await page.getByRole("button", { name: "Save Book" }).click();
  await expect(page.getByText("Book saved successfully.")).toBeVisible();
});
