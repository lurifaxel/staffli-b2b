import { expect, test, type Page } from "@playwright/test";

const keyboardShortcut = (shortcut: string) =>
  process.platform === "darwin" ? shortcut.replace("Control", "Meta") : shortcut;

const setColorInputValue = async (page: Page, value: string) => {
  await page.getByLabel("Pick active color").evaluate((input, nextValue) => {
    const element = input as HTMLInputElement;
    element.value = nextValue;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
};

const setRangeInputValue = async (page: Page, label: string, value: number) => {
  await page.getByLabel(label).evaluate((input, nextValue) => {
    const element = input as HTMLInputElement;
    element.value = String(nextValue);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
};

const getCanvasPixel = async (
  page: Page,
  x: number,
  y: number,
) =>
  page.getByLabel(/Manual editor for coloring page/).evaluate(
    (canvas, point) => {
      const ctx = (canvas as HTMLCanvasElement).getContext("2d", {
        willReadFrequently: true,
      });
      const data = ctx?.getImageData(point.x, point.y, 1, 1).data;
      if (!data) return null;
      return `#${[data[0], data[1], data[2]]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("")}`;
    },
    { x, y },
  );

const clickCanvasPoint = async (
  page: Page,
  x: number,
  y: number,
  options?: { modifiers?: ("Alt" | "Meta" | "Control" | "Shift")[] },
) => {
  const canvas = page.getByLabel(/Manual editor for coloring page/);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error("Canvas is not visible.");
  }

  await canvas.click({
    position: {
      x: (x / 1024) * box.width,
      y: (y / 1024) * box.height,
    },
    modifiers: options?.modifiers,
  });
};

const dragCanvasPoint = async (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
) => {
  const canvas = page.getByLabel(/Manual editor for coloring page/);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error("Canvas is not visible.");
  }

  const toViewportPoint = (point: { x: number; y: number }) => ({
    x: box.x + (point.x / 1024) * box.width,
    y: box.y + (point.y / 1024) * box.height,
  });

  const start = toViewportPoint(from);
  const end = toViewportPoint(to);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
};

const drawCanvasRect = async (
  page: Page,
  backgroundColor: string,
  rectColor: string,
  rect: { x: number; y: number; width: number; height: number },
) => {
  await page.getByLabel(/Manual editor for coloring page/).evaluate(
    (canvas, payload) => {
      const element = canvas as HTMLCanvasElement;
      const ctx = element.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas context unavailable.");
      }
      ctx.clearRect(0, 0, element.width, element.height);
      ctx.fillStyle = payload.backgroundColor;
      ctx.fillRect(0, 0, element.width, element.height);
      ctx.fillStyle = payload.rectColor;
      ctx.fillRect(payload.rect.x, payload.rect.y, payload.rect.width, payload.rect.height);
    },
    { backgroundColor, rectColor, rect },
  );
};

const prepareEditableColoringPage = async (page: Page) => {
  await page.goto("/coloring-books?leadId=1&company=AIK%20Fotboll");
  await page.getByRole("button", { name: "Generate 24 prompts" }).click();
  await expect(
    page.getByText("Prompts ready. You can reorder before generating."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Regenerate" }).click();
  await expect(
    page.getByText("Generated new version for page 1."),
  ).toBeVisible();
  await expect(page.getByLabel(/Manual editor for coloring page/)).toBeVisible();
};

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

test("manual editor undo and redo shortcuts restore canvas pixels", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);
  await setColorInputValue(page, "#ff0000");
  await expect(page.getByLabel("Pick active color")).toHaveValue("#ff0000");

  const samplePoint = { x: 820, y: 820 };
  const originalPixel = await getCanvasPixel(page, samplePoint.x, samplePoint.y);

  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  await page.keyboard.press(keyboardShortcut("Control+z"));
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe(originalPixel);

  await page.keyboard.press(keyboardShortcut("Control+Shift+z"));
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");
});

test("custom colors persist and alt-click samples image colors", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  await setColorInputValue(page, "#ff0000");
  await expect(page.getByLabel("Pick active color")).toHaveValue("#ff0000");

  const preview = page.getByAltText("Preview 1");
  await preview.click({
    modifiers: ["Alt"],
    position: { x: 6, y: 6 },
  });

  await expect
    .poll(() => page.getByLabel("Pick active color").inputValue())
    .not.toBe("#ff0000");

  await setColorInputValue(page, "#00ff00");
  await expect(page.getByLabel("Pick active color")).toHaveValue("#00ff00");
});

test("fill and eraser tools update canvas pixels", async ({ page }) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  const samplePoint = { x: 820, y: 820 };
  const originalPixel = await getCanvasPixel(page, samplePoint.x, samplePoint.y);

  await setColorInputValue(page, "#00ff00");
  await page.getByRole("button", { name: "fill" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#00ff00");

  await page.getByRole("button", { name: "eraser" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .not.toBe("#00ff00");
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe(originalPixel);
});

test("unsaved manual edits survive unrelated prompt updates", async ({ page }) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  const samplePoint = { x: 820, y: 820 };
  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  const promptField = page.locator("textarea").last();
  await promptField.focus();
  await promptField.press("End");
  await promptField.type(" updated");

  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");
});

test("dark fill still spreads when closure sensitivity is high", async ({ page }) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  await drawCanvasRect(
    page,
    "#ffffff",
    "#f0f0f0",
    { x: 400, y: 400, width: 180, height: 180 },
  );
  await expect
    .poll(() => getCanvasPixel(page, 450, 450))
    .toBe("#f0f0f0");
  await setRangeInputValue(page, "Edge bleed", 0);
  await setRangeInputValue(page, "Closure sensitivity", 8);
  await setRangeInputValue(page, "Fill tolerance", 0);
  await setColorInputValue(page, "#111111");
  await page.getByRole("button", { name: "fill" }).click();
  await clickCanvasPoint(page, 450, 450);

  await expect
    .poll(() => getCanvasPixel(page, 560, 560))
    .toBe("#111111");
});

test("selection tool moves drawn content to a new canvas position", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await dragCanvasPoint(
    page,
    { x: 780, y: 780 },
    { x: 840, y: 840 },
  );
  await expect
    .poll(() => getCanvasPixel(page, 800, 800))
    .toBe("#ff0000");

  await page.getByRole("button", { name: "select" }).click();
  await dragCanvasPoint(
    page,
    { x: 760, y: 760 },
    { x: 860, y: 860 },
  );
  await dragCanvasPoint(
    page,
    { x: 800, y: 800 },
    { x: 650, y: 650 },
  );

  await expect
    .poll(() => getCanvasPixel(page, 800, 800))
    .not.toBe("#ff0000");
  await expect
    .poll(() => getCanvasPixel(page, 650, 650))
    .toBe("#ff0000");
});

test("reset canvas restores the active version image", async ({ page }) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  const samplePoint = { x: 820, y: 820 };
  const originalPixel = await getCanvasPixel(page, samplePoint.x, samplePoint.y);

  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  await page.getByRole("button", { name: "Reset canvas" }).click();
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe(originalPixel);
});

test("manual editor keeps a black page border around coloring book images", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  await expect
    .poll(() => getCanvasPixel(page, 20, 20))
    .toBe("#000000");

  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, 820, 820);
  await page.getByRole("button", { name: "Reset canvas" }).click();

  await expect
    .poll(() => getCanvasPixel(page, 20, 20))
    .toBe("#000000");
});

test("reset canvas clears stale pixels and shows an error when the source image fails to load", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  const samplePoint = { x: 820, y: 820 };
  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  await page.evaluate(() => {
    const NativeImage = window.Image;
    class FailingImage extends NativeImage {
      set src(_value: string) {
        window.setTimeout(() => {
          if (typeof this.onerror === "function") {
            this.onerror(new Event("error"));
          }
        }, 0);
      }
    }

    (window as Window & typeof globalThis & { Image: typeof Image }).Image = FailingImage as typeof Image;
  });

  await page.getByRole("button", { name: "Reset canvas" }).click();
  await expect(
    page.getByText("Failed to load the selected image into the manual editor."),
  ).toBeVisible();
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ffffff");
});

test("saving a manual edit creates a new attempt and reset keeps the saved version", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);
  await expect(page.getByText("1 attempts stored in Supabase.")).toBeVisible();

  const samplePoint = { x: 820, y: 820 };
  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  await page.getByRole("button", { name: "Save manual edit" }).click();
  await expect(
    page.getByText("Manual edits saved as a new version for page 1."),
  ).toBeVisible();
  await expect(page.getByText("2 attempts stored in Supabase.")).toBeVisible();

  await setColorInputValue(page, "#00ff00");
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#00ff00");

  await page.getByRole("button", { name: "Reset canvas" }).click();
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");
});

test("Cmd/Ctrl+S during a manual upload persists the new version to the saved book", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await prepareEditableColoringPage(page);

  const savedStructures: unknown[] = [];

  await page.route("**/api/coloring-books", async (route) => {
    if (route.request().method() === "POST") {
      savedStructures.push(route.request().postDataJSON());
    }
    await route.continue();
  });

  await page.route("**/api/coloring-books/upload", async (route) => {
    await page.waitForTimeout(500);
    await route.continue();
  });

  const samplePoint = { x: 820, y: 820 };
  await setColorInputValue(page, "#ff0000");
  await page.getByRole("button", { name: "draw" }).click();
  await clickCanvasPoint(page, samplePoint.x, samplePoint.y);
  await expect
    .poll(() => getCanvasPixel(page, samplePoint.x, samplePoint.y))
    .toBe("#ff0000");

  await page.getByRole("button", { name: "Save manual edit" }).click();
  await expect(page.getByRole("button", { name: "Saving..." })).toBeVisible();

  await page.keyboard.press(keyboardShortcut("Control+s"));

  await expect(
    page.getByText("Manual edits saved as a new version for page 1."),
  ).toBeVisible();
  await expect(page.getByText("Book saved successfully.")).toBeVisible();
  await expect(page.getByText("2 attempts stored in Supabase.")).toBeVisible();
  await expect
    .poll(() => {
      const latestSave = savedStructures.at(-1) as
        | { structure?: Array<{ versions?: unknown[] }> }
        | undefined;
      return latestSave?.structure?.[0]?.versions?.length ?? 0;
    })
    .toBe(2);
});
