import {
  createStripeProvider,
  getPublicCheckoutStatus,
  getSessionId,
  sendCheckoutError,
} from "../lib/checkout.js";

export function createCheckoutStatusHandler({ env = process.env, getStripe } = {}) {
  const stripeProvider = getStripe ?? createStripeProvider({ env });

  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({
        error: { code: "method_not_allowed", message: "Method not allowed." },
      });
    }

    try {
      const sessionId = getSessionId(req);
      const stripe = await stripeProvider();
      const session = await stripe.checkout.sessions.retrieve(sessionId);

      // This is a public status projection, never the full Stripe Session.
      // The client may confirm a donation only for complete + paid.
      return res.status(200).json(getPublicCheckoutStatus(session));
    } catch (error) {
      return sendCheckoutError(res, error, "Unable to verify this payment. Please try again.");
    }
  };
}

export default createCheckoutStatusHandler();
