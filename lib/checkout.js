export const CANONICAL_ORIGIN = "https://www.exodusrecovery.org";
export const STRIPE_API_VERSION = "2024-06-20";
export const MIN_DONATION_CENTS = 100;
export const MAX_DONATION_CENTS = 10_000_000;

// These are the five public monthly prices already used by the live site.
export const MONTHLY_PRICES = Object.freeze({
  25: "price_1SQdWEBrWBoIIHjWnOeeyFNE",
  50: "price_1SQdWEBrWBoIIHjWpWfpPtzs",
  100: "price_1SQdWEBrWBoIIHjW4nXcPcBM",
  200: "price_1SQdWEBrWBoIIHjWnHMtdv84",
  500: "price_1SQdWEBrWBoIIHjWqHoNPT0i",
});

const monthlyPriceIds = new Set(Object.values(MONTHLY_PRICES));
const checkoutStatuses = new Set(["open", "complete", "expired"]);
const paymentStatuses = new Set(["paid", "unpaid", "no_payment_required"]);
const checkoutModes = new Set(["payment", "subscription", "setup"]);

export class CheckoutValidationError extends Error {}
export class CheckoutConfigurationError extends Error {}

function rejectUnknownFields(body, allowed) {
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new CheckoutValidationError("Only the supported donation fields are accepted.");
  }
}

export function validateDonation(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CheckoutValidationError("Send the donation details as a JSON object.");
  }

  if (body.mode === "payment") {
    rejectUnknownFields(body, ["mode", "amount", "currency"]);
    if (
      !Number.isSafeInteger(body.amount) ||
      body.amount < MIN_DONATION_CENTS ||
      body.amount > MAX_DONATION_CENTS
    ) {
      throw new CheckoutValidationError(
        "Enter a USD donation from $1 to $100,000 in whole cents.",
      );
    }
    if (body.currency !== undefined && body.currency !== "usd") {
      throw new CheckoutValidationError("Only USD donations are supported.");
    }
    return { mode: "payment", amount: body.amount };
  }

  if (body.mode === "subscription") {
    rejectUnknownFields(body, ["mode", "price_id"]);
    if (typeof body.price_id !== "string" || !monthlyPriceIds.has(body.price_id)) {
      throw new CheckoutValidationError("Choose one of the supported monthly donation amounts.");
    }
    return { mode: "subscription", price_id: body.price_id };
  }

  throw new CheckoutValidationError("Choose a one-time or monthly donation.");
}

export function getReturnOrigin(rawDomain) {
  if (rawDomain === undefined || rawDomain === null || rawDomain === "") {
    return CANONICAL_ORIGIN;
  }
  if (typeof rawDomain !== "string") throw new CheckoutConfigurationError();
  const domain = rawDomain.trim();
  if (!domain) return CANONICAL_ORIGIN;

  try {
    if (/\s|[\u0000-\u001f\u007f\\]/u.test(domain) || domain.startsWith("//")) {
      throw new Error("Invalid origin");
    }
    const url = new URL(domain.includes("://") ? domain : `https://${domain}`);
    const localHttp =
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !localHttp) ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/+$/u.test(url.pathname)
    ) {
      throw new Error("Invalid origin");
    }
    return url.origin;
  } catch {
    throw new CheckoutConfigurationError();
  }
}

export function buildCheckoutParameters(donation, origin) {
  const returnUrls = {
    success_url: `${origin}/donate/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/donate/canceled`,
  };

  if (donation.mode === "subscription") {
    return {
      mode: "subscription",
      line_items: [{ price: donation.price_id, quantity: 1 }],
      ...returnUrls,
    };
  }

  return {
    mode: "payment",
    submit_type: "donate",
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: "One-time Donation" },
          unit_amount: donation.amount,
        },
        quantity: 1,
      },
    ],
    ...returnUrls,
  };
}

export function createStripeProvider({
  env = process.env,
  loadStripe = () => import("stripe"),
} = {}) {
  let clientPromise;

  return async function getStripe() {
    if (!clientPromise) {
      const secretKey = env.STRIPE_SECRET_KEY;
      if (typeof secretKey !== "string" || !secretKey.trim()) {
        throw new CheckoutConfigurationError();
      }

      // Neither the SDK nor the configured key is accessed until a valid request
      // needs Stripe. One promise also avoids duplicate concurrent initialization.
      clientPromise = Promise.resolve()
        .then(loadStripe)
        .then((module) => {
          const Stripe = module.default ?? module;
          return new Stripe(secretKey.trim(), { apiVersion: STRIPE_API_VERSION });
        })
        .catch((error) => {
          clientPromise = undefined;
          throw error;
        });
    }
    return clientPromise;
  };
}

export function getCheckoutUrl(session) {
  if (
    typeof session?.url !== "string" ||
    !session.url ||
    session.url !== session.url.trim() ||
    /[\u0000-\u001f\u007f]/u.test(session.url)
  ) {
    throw new Error("Invalid provider response");
  }
  const url = new URL(session.url);
  if (
    url.protocol !== "https:" ||
    !["checkout.stripe.com", "donate.stripe.com"].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new Error("Invalid provider response");
  }
  return session.url;
}

export function getSessionId(req) {
  let fromUrl;
  if (typeof req.url === "string") {
    let ids;
    try {
      ids = new URL(req.url, CANONICAL_ORIGIN).searchParams.getAll("session_id");
    } catch {
      throw new CheckoutValidationError("A valid Checkout Session ID is required.");
    }
    if (ids.length > 1) {
      throw new CheckoutValidationError("Provide exactly one Checkout Session ID.");
    }
    fromUrl = ids[0];
  }

  const fromQuery = req.query?.session_id;
  const sessionId = fromQuery === undefined ? fromUrl : fromQuery;
  if (
    typeof sessionId !== "string" ||
    sessionId.length > 255 ||
    !/^cs_(?:test|live)_[a-zA-Z0-9]{16,}$/u.test(sessionId) ||
    (fromUrl !== undefined && fromUrl !== sessionId)
  ) {
    throw new CheckoutValidationError("A valid Checkout Session ID is required.");
  }
  return sessionId;
}

export function getPublicCheckoutStatus(session) {
  if (
    !session ||
    !checkoutStatuses.has(session.status) ||
    !paymentStatuses.has(session.payment_status) ||
    !checkoutModes.has(session.mode) ||
    (session.amount_total !== null &&
      (!Number.isSafeInteger(session.amount_total) || session.amount_total < 0)) ||
    (session.currency !== null &&
      (typeof session.currency !== "string" || !/^[a-z]{3}$/u.test(session.currency)))
  ) {
    throw new Error("Invalid provider response");
  }

  return {
    status: session.status,
    payment_status: session.payment_status,
    mode: session.mode,
    amount_total: session.amount_total,
    currency: session.currency,
  };
}

export function sendCheckoutError(res, error, providerMessage) {
  if (error instanceof CheckoutValidationError) {
    return res.status(400).json({ error: { code: "invalid_request", message: error.message } });
  }
  if (error instanceof CheckoutConfigurationError) {
    return res.status(503).json({
      error: {
        code: "donations_unavailable",
        message: "Online donations are temporarily unavailable. Please try again later.",
      },
    });
  }
  // Do not serialize or log Stripe exceptions: they may contain request or donor data.
  return res.status(502).json({
    error: { code: "payment_provider_error", message: providerMessage },
  });
}
