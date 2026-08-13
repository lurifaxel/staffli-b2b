import test from "node:test";
import assert from "node:assert/strict";
import { calculateCommercialRow, makePayload, parseLookupTemplate } from "../scripts/cloudprinter-prices.mjs";

test("commercial calculation removes VAT and computes margins", () => {
  const row = calculateCommercialRow({ quantity: 100, price: "194.13", vat: "38.83", shippingPrice: "20", shippingVat: "4", currency: "EUR" });
  assert.equal(row.wholesaleExVat, 171.3);
  assert.equal(row.costPerUnit, 1.713);
  assert.equal(row.proposedMaifPriceExVat, 47);
  assert.ok(row.maifMarginAt100InclVat > 0);
  assert.ok(row.grossMargin > 0 && row.grossMargin < 1);
});

test("payload keeps exact product and options while changing only quantity and API key", () => {
  const template = parseLookupTemplate(JSON.stringify({
    country: "SE",
    currency: "SEK",
    items: [{ reference: "staffli-price-check", product: "exact_product", count: "1", options: [{ type: "exact_option", count: "24" }] }],
  }));
  const payload = makePayload(template, 250, "secret-value");
  assert.deepEqual(payload.items[0].options, template.items[0].options);
  assert.equal(payload.items[0].product, "exact_product");
  assert.equal(payload.items[0].count, "250");
  assert.equal(payload.apikey, "secret-value");
});

test("template parser rejects arrays", () => {
  assert.throws(() => parseLookupTemplate("[]"), /must be a JSON object/);
});

test("source does not print or expose the API key", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../scripts/cloudprinter-prices.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /console\.log\(.*apiKey/i);
});
