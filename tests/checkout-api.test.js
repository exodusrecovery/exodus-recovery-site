import test from "node:test";
import assert from "node:assert/strict";
import { createCheckoutHandler } from "../api/create-checkout-session.js";
import { createCheckoutStatusHandler } from "../api/checkout-status.js";
import {
  CheckoutConfigurationError,
  createStripeProvider,
  MONTHLY_PRICES,
} from "../lib/checkout.js";

const SESSION_ID = "cs_test_a11YYufWQzNY63zpQ6QSNRQhkUpVph4WRmzW0zWJO2znZKdVujZ0N0S22u";
const CHECKOUT_URL = `https://checkout.stripe.com/c/pay/${SESSION_ID}`;
const EXPECTED_PRICES = {
  25: "price_1SQdWEBrWBoIIHjWnOeeyFNE",
  50: "price_1SQdWEBrWBoIIHjWpWfpPtzs",
  100: "price_1SQdWEBrWBoIIHjW4nXcPcBM",
  200: "price_1SQdWEBrWBoIIHjWnHMtdv84",
  500: "price_1SQdWEBrWBoIIHjWqHoNPT0i",
};

function mockResponse() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(handler, request) {
  const response = mockResponse();
  await handler(request, response);
  return response;
}

function paidSession(overrides = {}) {
  return {
    status: "complete",
    payment_status: "paid",
    mode: "payment",
    amount_total: 2500,
    currency: "usd",
    ...overrides,
  };
}

function mockStripe({ create = async () => ({ url: CHECKOUT_URL }), retrieve = async () => paidSession() } = {}) {
  const calls = { initialize: 0, create: [], retrieve: [] };
  const client = {
    checkout: {
      sessions: {
        async create(parameters) { calls.create.push(parameters); return create(parameters); },
        async retrieve(id) { calls.retrieve.push(id); return retrieve(id); },
      },
    },
  };
  return {
    calls,
    async getStripe() { calls.initialize += 1; return client; },
  };
}

test("unsupported methods return Allow without reading configuration or initializing Stripe", async () => {
  const forbiddenConfig = new Proxy({}, { get() { throw new Error("Configuration must not be read"); } });
  for (const [factory, method, allow] of [
    [createCheckoutHandler, "GET", "POST"],
    [createCheckoutStatusHandler, "POST", "GET"],
  ]) {
    const response = await invoke(factory({ env: forbiddenConfig }), { method });
    assert.equal(response.statusCode, 405);
    assert.equal(response.headers.allow, allow);
    assert.equal(response.headers["cache-control"], "no-store");
  }
});

test("one-time donations accept both inclusive bounds and force USD with trusted return URLs", async () => {
  const provider = mockStripe();
  const handler = createCheckoutHandler({ env: {}, getStripe: provider.getStripe });
  for (const amount of [100, 10_000_000]) {
    const response = await invoke(handler, {
      method: "POST",
      body: { mode: "payment", amount },
      headers: { host: "attacker.example", origin: "https://attacker.example", "x-forwarded-host": "attacker.example" },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { url: CHECKOUT_URL });
    assert.equal(response.headers["cache-control"], "no-store");
    const sent = provider.calls.create.at(-1);
    assert.equal(sent.line_items[0].price_data.unit_amount, amount);
    assert.equal(sent.line_items[0].price_data.currency, "usd");
    assert.equal(sent.line_items[0].quantity, 1);
    assert.equal(sent.mode, "payment");
    assert.equal(sent.success_url, "https://www.exodusrecovery.org/donate/success?session_id={CHECKOUT_SESSION_ID}");
    assert.equal(sent.cancel_url, "https://www.exodusrecovery.org/donate/canceled");
  }
});

test("invalid amount types, fractional cents and out-of-range values never reach Stripe", async () => {
  const provider = mockStripe();
  const handler = createCheckoutHandler({ env: {}, getStripe: provider.getStripe });
  for (const amount of [99, 10_000_001, -100, 0, 100.5, "100", true, null, undefined, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const response = await invoke(handler, { method: "POST", body: { mode: "payment", amount } });
    assert.equal(response.statusCode, 400, `unexpected result for ${String(amount)}`);
    assert.equal(response.body.error.code, "invalid_request");
  }
  assert.equal(provider.calls.initialize, 0);
  assert.equal(provider.calls.create.length, 0);
});

test("malformed JSON bodies, modes, currencies and request-controlled redirects are rejected", async () => {
  const provider = mockStripe();
  const handler = createCheckoutHandler({ env: {}, getStripe: provider.getStripe });
  const invalidBodies = [
    null, undefined, [], "{\"mode\":\"payment\",\"amount\":100}", {},
    { mode: "setup", amount: 100 },
    { mode: "payment", amount: 100, currency: "eur" },
    { mode: "payment", amount: 100, currency: "USD" },
    { mode: "payment", amount: 100, currency: null },
    { mode: "payment", amount: 100, success_url: "https://attacker.example" },
    { mode: "payment", amount: 100, price_id: EXPECTED_PRICES[25] },
  ];
  for (const body of invalidBodies) {
    const response = await invoke(handler, { method: "POST", body });
    assert.equal(response.statusCode, 400);
  }
  assert.equal(provider.calls.initialize, 0);
  const accepted = await invoke(handler, { method: "POST", body: { mode: "payment", amount: 123, currency: "usd" } });
  assert.equal(accepted.statusCode, 200);
});

test("all and only the five established monthly prices are accepted", async () => {
  assert.deepEqual(MONTHLY_PRICES, EXPECTED_PRICES);
  const provider = mockStripe();
  const handler = createCheckoutHandler({ env: {}, getStripe: provider.getStripe });
  for (const price_id of Object.values(EXPECTED_PRICES)) {
    const response = await invoke(handler, { method: "POST", body: { mode: "subscription", price_id } });
    assert.equal(response.statusCode, 200);
    const sent = provider.calls.create.at(-1);
    assert.equal(sent.mode, "subscription");
    assert.deepEqual(sent.line_items, [{ price: price_id, quantity: 1 }]);
    assert.equal(Object.hasOwn(sent, "price_data"), false);
  }
  for (const price_id of ["price_unapproved", "", null, undefined, 25, ` ${EXPECTED_PRICES[25]}`]) {
    const response = await invoke(handler, { method: "POST", body: { mode: "subscription", price_id } });
    assert.equal(response.statusCode, 400);
  }
  const extraAmount = await invoke(handler, { method: "POST", body: { mode: "subscription", price_id: EXPECTED_PRICES[25], amount: 100 } });
  assert.equal(extraAmount.statusCode, 400);
  assert.equal(provider.calls.create.length, 5);
});

test("configured DOMAIN is normalized and is independent of request headers", async () => {
  for (const [DOMAIN, origin] of [
    [" preview.exodusrecovery.org/ ", "https://preview.exodusrecovery.org"],
    ["https://exodusrecovery.org///", "https://exodusrecovery.org"],
    ["preview.exodusrecovery.org:8443/", "https://preview.exodusrecovery.org:8443"],
    ["http://localhost:3000/", "http://localhost:3000"],
  ]) {
    const provider = mockStripe();
    const handler = createCheckoutHandler({ env: { DOMAIN }, getStripe: provider.getStripe });
    const response = await invoke(handler, { method: "POST", body: { mode: "payment", amount: 100 }, headers: { origin: "https://attacker.example" } });
    assert.equal(response.statusCode, 200);
    assert.equal(provider.calls.create[0].cancel_url, `${origin}/donate/canceled`);
  }
});

test("malformed DOMAIN fails closed before creating a session", async () => {
  for (const DOMAIN of [
    "https://user:password@example.com", "https://example.com/path", "https://example.com?redirect=evil",
    "https://example.com#fragment", "javascript:alert(1)", "http://example.com", "//example.com", "https://bad host", "https://example.com\\path", 123,
  ]) {
    const provider = mockStripe();
    const handler = createCheckoutHandler({ env: { DOMAIN }, getStripe: provider.getStripe });
    const response = await invoke(handler, { method: "POST", body: { mode: "payment", amount: 100 } });
    assert.equal(response.statusCode, 503);
    assert.equal(provider.calls.initialize, 0);
    assert.equal(JSON.stringify(response.body).includes(String(DOMAIN)), false);
  }
});

test("missing configuration produces sanitized 503 responses for both APIs", async () => {
  const createResponse = await invoke(createCheckoutHandler({ env: {} }), { method: "POST", body: { mode: "payment", amount: 100 } });
  const statusResponse = await invoke(createCheckoutStatusHandler({ env: {} }), { method: "GET", query: { session_id: SESSION_ID } });
  for (const response of [createResponse, statusResponse]) {
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.error.code, "donations_unavailable");
    assert.equal(JSON.stringify(response.body).includes("STRIPE_SECRET_KEY"), false);
  }
});

test("Stripe SDK initialization is lazy, shared across concurrent requests, and keeps the existing API version", async () => {
  let loads = 0;
  let constructions = 0;
  class FakeStripe {
    constructor(key, options) {
      constructions += 1;
      assert.equal(key, "fixture-provider-key");
      assert.deepEqual(options, { apiVersion: "2024-06-20" });
    }
  }
  const getStripe = createStripeProvider({
    env: { STRIPE_SECRET_KEY: "fixture-provider-key" },
    loadStripe: async () => { loads += 1; return { default: FakeStripe }; },
  });
  assert.equal(loads, 0);
  assert.equal(constructions, 0);
  const [first, second] = await Promise.all([getStripe(), getStripe()]);
  assert.equal(first, second);
  assert.equal(loads, 1);
  assert.equal(constructions, 1);

  const missing = createStripeProvider({ env: {}, loadStripe: async () => { throw new Error("SDK must not load"); } });
  await assert.rejects(missing(), CheckoutConfigurationError);
});

test("provider exceptions are sanitized for create and retrieve", async () => {
  const privateDetail = "provider-internal-detail donor@example.invalid fixture-private-value";
  const provider = mockStripe({
    create: async () => { throw new Error(privateDetail); },
    retrieve: async () => { throw new Error(privateDetail); },
  });
  const createResponse = await invoke(createCheckoutHandler({ env: {}, getStripe: provider.getStripe }), { method: "POST", body: { mode: "payment", amount: 100 } });
  const statusResponse = await invoke(createCheckoutStatusHandler({ env: {}, getStripe: provider.getStripe }), { method: "GET", query: { session_id: SESSION_ID } });
  for (const response of [createResponse, statusResponse]) {
    assert.equal(response.statusCode, 502);
    assert.equal(response.body.error.code, "payment_provider_error");
    assert.equal(JSON.stringify(response.body).includes(privateDetail), false);
    assert.equal(Object.hasOwn(response.body.error, "stack"), false);
  }
});

test("missing or unsafe provider checkout URLs are not returned to the browser", async () => {
  for (const url of [undefined, null, "", "javascript:alert(1)", "http://checkout.stripe.com/", "https://user:pass@checkout.stripe.com/"]) {
    const provider = mockStripe({ create: async () => ({ url }) });
    const response = await invoke(createCheckoutHandler({ env: {}, getStripe: provider.getStripe }), { method: "POST", body: { mode: "payment", amount: 100 } });
    assert.equal(response.statusCode, 502);
    assert.equal(Object.hasOwn(response.body, "url"), false);
  }
});

test("checkout redirects allow only the two Stripe hosts with the default HTTPS port", async () => {
  for (const url of [
    "https://attacker.example/checkout",
    "https://checkout.stripe.com.attacker.example/checkout",
    "https://checkout.stripe.com:8443/checkout",
    "https://donate.stripe.com:8443/checkout",
  ]) {
    const provider = mockStripe({ create: async () => ({ url }) });
    const response = await invoke(createCheckoutHandler({ env: {}, getStripe: provider.getStripe }), { method: "POST", body: { mode: "payment", amount: 100 } });
    assert.equal(response.statusCode, 502);
    assert.equal(Object.hasOwn(response.body, "url"), false);
  }
  for (const url of [CHECKOUT_URL, "https://donate.stripe.com/fixture", "https://checkout.stripe.com:443/fixture"]) {
    const provider = mockStripe({ create: async () => ({ url }) });
    const response = await invoke(createCheckoutHandler({ env: {}, getStripe: provider.getStripe }), { method: "POST", body: { mode: "payment", amount: 100 } });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { url });
  }
});

test("missing, repeated, malformed or oversized session IDs do not reach Stripe", async () => {
  const provider = mockStripe();
  const handler = createCheckoutStatusHandler({ env: {}, getStripe: provider.getStripe });
  for (const session_id of [undefined, null, "", [], [SESSION_ID], [SESSION_ID, SESSION_ID], "cs_test_short", "pi_test_wrongresource", ` ${SESSION_ID}`, `${SESSION_ID}/extra`, `cs_test_${"a".repeat(256)}`]) {
    const response = await invoke(handler, { method: "GET", query: { session_id } });
    assert.equal(response.statusCode, 400);
  }
  const repeated = await invoke(handler, { method: "GET", url: `/api/checkout-status?session_id=${SESSION_ID}&session_id=${SESSION_ID}`, query: { session_id: SESSION_ID } });
  assert.equal(repeated.statusCode, 400);
  const conflicting = await invoke(handler, { method: "GET", url: `/api/checkout-status?session_id=${SESSION_ID}`, query: { session_id: SESSION_ID.replace("test", "live") } });
  assert.equal(conflicting.statusCode, 400);
  assert.equal(provider.calls.initialize, 0);
});

test("status retrieval exposes exactly five public fields and never donor data", async () => {
  const provider = mockStripe({ retrieve: async () => paidSession({
    id: SESSION_ID,
    customer: "cus_private",
    customer_email: "donor@example.invalid",
    customer_details: { name: "Private donor", address: { city: "Private city" } },
    metadata: { private_note: "Sensitive note" },
    payment_intent: "pi_private",
    url: CHECKOUT_URL,
  }) });
  const response = await invoke(createCheckoutStatusHandler({ env: {}, getStripe: provider.getStripe }), {
    method: "GET", url: `/api/checkout-status?session_id=${SESSION_ID}`,
  });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, paidSession());
  assert.deepEqual(provider.calls.retrieve, [SESSION_ID]);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(JSON.stringify(response.body).includes("private"), false);
  assert.equal(Object.hasOwn(response.body, "success"), false);
});

test("payment confirmation remains true only for complete plus paid", async () => {
  for (const [status, payment_status, confirmed] of [
    ["complete", "paid", true],
    ["complete", "unpaid", false],
    ["complete", "no_payment_required", false],
    ["open", "paid", false],
    ["expired", "unpaid", false],
  ]) {
    const provider = mockStripe({ retrieve: async () => paidSession({ status, payment_status }) });
    const response = await invoke(createCheckoutStatusHandler({ env: {}, getStripe: provider.getStripe }), { method: "GET", query: { session_id: SESSION_ID } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.status, status);
    assert.equal(response.body.payment_status, payment_status);
    assert.equal(response.body.status === "complete" && response.body.payment_status === "paid", confirmed);
  }
});

test("unexpected provider status shapes fail without serializing private nested data", async () => {
  for (const overrides of [
    { status: "unknown" }, { payment_status: { email: "private@example.invalid" } },
    { amount_total: "2500" }, { amount_total: -1 }, { currency: { donor: "private" } },
  ]) {
    const provider = mockStripe({ retrieve: async () => paidSession(overrides) });
    const response = await invoke(createCheckoutStatusHandler({ env: {}, getStripe: provider.getStripe }), { method: "GET", query: { session_id: SESSION_ID } });
    assert.equal(response.statusCode, 502);
    assert.equal(JSON.stringify(response.body).includes("private"), false);
  }
});
