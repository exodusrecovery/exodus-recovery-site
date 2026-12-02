import test from 'node:test';
import assert from 'node:assert/strict';
import { dollarsToCents, donationPayload, checkedStripeUrl, paymentIsConfirmed, monthlyPrices } from '../site/payments-core.mjs';
import { MONTHLY_PRICES, validateDonation } from '../lib/checkout.js';

test('client keeps cents exact and rejects invalid amounts before checkout', () => {
  assert.equal(dollarsToCents('19.99'), 1999);
  assert.equal(dollarsToCents('1'), 100);
  assert.equal(dollarsToCents('100000'), 10000000);
  for (const input of ['', '0', '-5', '1.999', '1e3', '100000.01', 'Infinity', '<script>']) assert.throws(() => dollarsToCents(input));
});
test('every frontend donation choice is accepted by the backend contract', () => {
  assert.deepEqual(monthlyPrices, MONTHLY_PRICES);
  for (const amount of Object.keys(monthlyPrices)) assert.equal(validateDonation(donationPayload('monthly', amount)).mode, 'subscription');
  assert.equal(validateDonation(donationPayload('once', '25.50')).amount, 2550);
  assert.throws(() => donationPayload('monthly', '26'));
  assert.throws(() => donationPayload('weekly', '25'));
});
test('only exact trusted Stripe checkout origins may receive a redirect', () => {
  assert.equal(checkedStripeUrl('https://checkout.stripe.com/c/pay/cs_example'), 'https://checkout.stripe.com/c/pay/cs_example');
  for (const url of ['javascript:alert(1)', 'https://checkout.stripe.com.evil.example/pay', 'https://user:password@checkout.stripe.com/pay', 'http://checkout.stripe.com/pay', 'https://checkout.stripe.com:8443/pay']) assert.throws(() => checkedStripeUrl(url));
});
test('thank-you screen must never treat an unpaid or missing session as paid', () => {
  assert.equal(paymentIsConfirmed({status:'complete',payment_status:'paid'}),true);
  for (const data of [null, {}, {status:'complete',payment_status:'unpaid'}, {status:'complete',payment_status:'no_payment_required'}, {status:'open',payment_status:'paid'}, {status:'expired',payment_status:'paid'}]) assert.equal(paymentIsConfirmed(data), false);
});
