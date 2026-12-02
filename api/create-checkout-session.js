import {
  buildCheckoutParameters,
  createStripeProvider,
  getCheckoutUrl,
  getReturnOrigin,
  sendCheckoutError,
  validateDonation,
} from "../lib/checkout.js";

export function createCheckoutHandler({ env = process.env, getStripe } = {}) {
  const stripeProvider = getStripe ?? createStripeProvider({ env });

  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({
        error: { code: "method_not_allowed", message: "Method not allowed." },
      });
    }

    try {
      const donation = validateDonation(req.body);
      const origin = getReturnOrigin(env.DOMAIN);
      const stripe = await stripeProvider();
      const session = await stripe.checkout.sessions.create(
        buildCheckoutParameters(donation, origin),
      );

      return res.status(200).json({ url: getCheckoutUrl(session) });
    } catch (error) {
      return sendCheckoutError(res, error, "Unable to start checkout. Please try again.");
    }
  };
}

export default createCheckoutHandler();
