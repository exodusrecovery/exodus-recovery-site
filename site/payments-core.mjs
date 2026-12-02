export const monthlyPrices = Object.freeze({
  25: 'price_1SQdWEBrWBoIIHjWnOeeyFNE',
  50: 'price_1SQdWEBrWBoIIHjWpWfpPtzs',
  100: 'price_1SQdWEBrWBoIIHjW4nXcPcBM',
  200: 'price_1SQdWEBrWBoIIHjWnHMtdv84',
  500: 'price_1SQdWEBrWBoIIHjWqHoNPT0i',
});

export function dollarsToCents(raw) {
  const value = String(raw).trim();
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount in US dollars, with no more than two decimal places.');
  const [dollars, cents = ''] = value.split('.');
  const total = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  if (!Number.isSafeInteger(total) || total < 100 || total > 10000000) throw new Error('Enter an amount between $1 and $100,000.');
  return total;
}

export function donationPayload(frequency, raw) {
  if (frequency === 'once') return { mode: 'payment', amount: dollarsToCents(raw), currency: 'usd' };
  if (frequency !== 'monthly' || !Object.hasOwn(monthlyPrices, String(raw))) throw new Error('Choose an available monthly donation amount.');
  return { mode: 'subscription', price_id: monthlyPrices[raw] };
}

export function checkedStripeUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !['checkout.stripe.com', 'donate.stripe.com'].includes(url.hostname)) throw new Error('The payment service returned an unexpected address. Please contact our team.');
  return url.href;
}

export function paymentIsConfirmed(data) {
  return data?.status === 'complete' && data?.payment_status === 'paid';
}
