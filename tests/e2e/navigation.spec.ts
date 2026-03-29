import { expect, test } from "@playwright/test";

test("main routes load in mock mode", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Staffli B2B" })).toBeVisible();
  await expect(page.getByText("Mock mode enabled")).toBeVisible();

  await page.getByRole("link", { name: "Leads" }).first().click();
  await expect(page).toHaveURL(/\/leads$/);
  await expect(page.getByRole("heading", { name: "Leads" })).toBeVisible();

  await page.getByRole("link", { name: "Research" }).first().click();
  await expect(page).toHaveURL(/\/research$/);
  await expect(
    page.getByRole("heading", { name: "Research", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Run research" })).toBeVisible();

  await page.getByRole("link", { name: "Organizations" }).first().click();
  await expect(page).toHaveURL(/\/organizations$/);
  await expect(
    page.getByRole("heading", { name: "Organizations", exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Coloring books" }).first().click();
  await expect(page).toHaveURL(/\/coloring-books$/);
  await expect(
    page.getByRole("heading", { name: "Coloring books" }),
  ).toBeVisible();
});
