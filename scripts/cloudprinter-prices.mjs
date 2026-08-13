import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });

const ENDPOINT = "https://api.cloudprinter.com/cloudcore/1.0/prices/lookup";
export const QUANTITIES = [50, 100, 250, 500, 1000];
export const DEFAULT_LOOKUP_TEMPLATE = {
  country: "SE",
  currency: "SEK",
  items: [{
    reference: "staffli-price-check",
    product: "textbook_pb_s200_s_bw",
    count: "1",
    options: [
      { type: "cover_250ecb", count: "1" },
      { type: "cover_finish_matte", count: "1" },
      { type: "total_pages", count: "24" },
      { type: "pageblock_100off", count: "24" },
    ],
  }],
};
export const MAIF_PRICES_EX_VAT = new Map([
  [50, 47],
  [100, 47],
  [250, 46],
  [500, 45],
  [1000, 43],
]);
export const DEFAULT_SHIPPING_LEVEL = "cp_ground";

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
};

export const parseLookupTemplate = (value) => {
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("must be a JSON object");
    }
    return parsed;
  } catch (error) {
    throw new Error(`CLOUDPRINTER_PRICE_LOOKUP_TEMPLATE ${error.message}.`);
  }
};

export const makePayload = (template, quantity, apiKey) => {
  const items = Array.isArray(template.items) ? template.items : [];
  if (items.length !== 1) {
    throw new Error("The lookup template must contain exactly one item.");
  }
  const item = items[0];
  if (typeof item.product !== "string" || !item.product.trim()) {
    throw new Error("The lookup template item must contain the exact CloudPrinter product.");
  }

  return {
    ...template,
    apikey: apiKey,
    items: [{ ...item, count: String(quantity) }],
  };
};

export const calculateCommercialRow = ({ quantity, price, vat, shippingPrice, shippingVat, currency, shippingService }) => {
  const total = Number(price);
  const tax = Number(vat);
  const shippingTotal = Number(shippingPrice);
  const shippingTax = Number(shippingVat);
  const wholesale = total - tax + shippingTotal - shippingTax;
  const maifPrice = MAIF_PRICES_EX_VAT.get(quantity);
  const maifNet = 100 / 1.06;
  const costPerUnit = wholesale / quantity;
  const maifMargin = (maifNet - maifPrice) / maifNet;
  const contributionPerUnit = maifPrice - costPerUnit;
  return {
    quantity,
    currency,
    cloudprinterTotal: total,
    cloudprinterVat: tax,
    shippingTotal,
    shippingVat: shippingTax,
    shippingService,
    totalWithShipping: total + shippingTotal,
    wholesaleExVat: wholesale,
    costPerUnit,
    proposedMaifPriceExVat: maifPrice,
    maifMarginAt100InclVat: maifMargin,
    contributionPerUnit,
    grossMargin: contributionPerUnit / maifPrice,
  };
};

const fetchPrice = async (payload) => {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`CloudPrinter returned non-JSON (${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(`CloudPrinter returned HTTP ${response.status}: ${data?.message || data?.error || "request failed"}`);
  }
  return data;
};

const format = (value) => Number(value).toFixed(2);

const getShippingQuote = (response, quantity, shippingLevel) => {
  const quotes = (response.shipments ?? []).flatMap((shipment) => shipment.quotes ?? []);
  const quote = quotes.find((item) => item.shipping_level === shippingLevel);
  if (!quote) {
    const available = [...new Set(quotes.map((item) => item.shipping_level).filter(Boolean))].join(", ") || "none";
    throw new Error(`CloudPrinter returned no ${shippingLevel} quote for ${quantity}; available: ${available}.`);
  }
  if (!["price", "vat", "currency"].every((field) => quote[field] != null)) {
    throw new Error(`CloudPrinter ${SHIPPING_LEVEL} quote for ${quantity} is incomplete.`);
  }
  if (!Number.isFinite(Number(quote.price)) || !Number.isFinite(Number(quote.vat))) {
    throw new Error(`CloudPrinter ${SHIPPING_LEVEL} quote for ${quantity} contains a non-numeric price or VAT.`);
  }
  return quote;
};

const main = async () => {
  const apiKey = required("CLOUDPRINTER_API_KEY");
  const template = process.env.CLOUDPRINTER_PRICE_LOOKUP_TEMPLATE
    ? parseLookupTemplate(process.env.CLOUDPRINTER_PRICE_LOOKUP_TEMPLATE)
    : DEFAULT_LOOKUP_TEMPLATE;
  const expectedCurrency = template.currency || "EUR";
  const shippingLevel = process.env.CLOUDPRINTER_SHIPPING_LEVEL || DEFAULT_SHIPPING_LEVEL;
  const results = [];

  for (const quantity of QUANTITIES) {
    const response = await fetchPrice(makePayload(template, quantity, apiKey));
    if (!["price", "vat", "currency", "expire_date"].every((field) => response[field] != null)) {
      throw new Error(`CloudPrinter response for ${quantity} is missing price, VAT, currency, or expiry.`);
    }
    if (response.currency !== expectedCurrency) {
      throw new Error(`CloudPrinter returned ${response.currency} for ${quantity}; expected ${expectedCurrency}.`);
    }
    if (!Number.isFinite(Number(response.price)) || !Number.isFinite(Number(response.vat))) {
      throw new Error(`CloudPrinter response for ${quantity} contains a non-numeric price or VAT.`);
    }
    if (Number.isNaN(Date.parse(response.expire_date))) {
      throw new Error(`CloudPrinter response for ${quantity} contains an invalid expiry date.`);
    }
    const shipping = getShippingQuote(response, quantity, shippingLevel);
    if (shipping.currency !== response.currency) {
      throw new Error(`CloudPrinter shipping currency differs from product currency for ${quantity}.`);
    }
    const row = calculateCommercialRow({
      quantity,
      price: response.price,
      vat: response.vat,
      shippingPrice: shipping.price,
      shippingVat: shipping.vat,
      currency: response.currency,
      shippingService: shipping.shipping_option ?? shipping.service,
    });
    results.push({ ...row, validUntil: response.expire_date ?? null });
  }

  console.log(`Fraktalternativ: ${shippingLevel}. Produkt- och fraktpris inkluderar moms; kostnad ex moms drar av båda momsbeloppen.`);
  console.log("Antal | Produkt inkl moms | Frakt inkl moms | Total inkl moms | Kostnad/st ex moms | MAIF ex moms | MAIF marginal | TB/st | Bruttomarginal | Giltig till");
  for (const row of results) {
    console.log(`${row.quantity} | ${row.currency} ${format(row.cloudprinterTotal)} | ${row.currency} ${format(row.shippingTotal)} | ${row.currency} ${format(row.totalWithShipping)} | ${format(row.costPerUnit)} kr | ${format(row.proposedMaifPriceExVat)} kr | ${format(row.maifMarginAt100InclVat * 100)}% | ${format(row.contributionPerUnit)} kr | ${format(row.grossMargin * 100)}% | ${row.validUntil ?? "saknas"}`);
  }
};

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
