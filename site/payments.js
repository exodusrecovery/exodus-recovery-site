import { donationPayload, checkedStripeUrl, paymentIsConfirmed } from './payments-core.mjs';

const button = document.querySelector('#donate-button');
if (button) {
  const card = button.closest('.donation-card');
  const amountButtons = [...card.querySelectorAll('[data-amount]')];
  const frequencyButtons = [...card.querySelectorAll('[data-frequency]')];
  const custom = card.querySelector('#custom-amount');
  const customField = card.querySelector('#custom-amount-field');
  const status = card.querySelector('.donation-status');
  let frequency = 'once';
  let amount = '50';
  let pending = false;

  function update() {
    amountButtons.forEach(item => {
      item.hidden = (frequency === 'monthly' && item.hasAttribute('data-once-only')) || (frequency === 'once' && item.hasAttribute('data-monthly-only'));
      item.setAttribute('aria-pressed', String(item.dataset.amount === amount));
    });
    frequencyButtons.forEach(item => item.setAttribute('aria-pressed', String(item.dataset.frequency === frequency)));
    card.querySelector('.amounts').classList.toggle('monthly-amounts', frequency === 'monthly');
    customField.hidden = amount !== 'custom';
    const dollars = Number(amount === 'custom' ? custom.value : amount);
    const label = Number.isFinite(dollars) && dollars > 0 ? '$' + dollars.toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'your gift';
    button.textContent = frequency === 'monthly' ? `Give ${label} monthly` : `Give ${label} securely`;
  }
  frequencyButtons.forEach(item => item.addEventListener('click', () => {
    if (pending) return;
    frequency = item.dataset.frequency;
    if ((frequency === 'monthly' && amount === 'custom') || (frequency === 'once' && ['200', '500'].includes(amount))) amount = '50';
    status.textContent = '';
    update();
  }));
  amountButtons.forEach(item => item.addEventListener('click', () => {
    if (pending) return;
    amount = item.dataset.amount;
    status.textContent = '';
    update();
    if (amount === 'custom') custom.focus();
  }));
  custom.addEventListener('input', () => {
    custom.setCustomValidity('');
    status.textContent = '';
    update();
  });
  function reset() {
    pending = false;
    card.querySelectorAll('button, input').forEach(control => control.disabled = false);
    update();
  }
  window.addEventListener('pageshow', reset);
  button.addEventListener('click', async () => {
    if (pending) return;
    let payload;
    try {
      payload = donationPayload(frequency, amount === 'custom' ? custom.value : amount);
    } catch (error) {
      status.textContent = error.message;
      if (amount === 'custom') {
        custom.setCustomValidity(error.message);
        custom.reportValidity();
      }
      return;
    }
    pending = true;
    card.querySelectorAll('button, input').forEach(control => control.disabled = true);
    button.textContent = 'Opening Stripe…';
    status.textContent = 'Please wait while your secure checkout opens.';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.url !== 'string') throw new Error('Checkout is temporarily unavailable. Please try again later or contact our team.');
      window.location.assign(checkedStripeUrl(data.url));
    } catch (error) {
      status.textContent = error.name === 'AbortError' ? 'The payment service took too long to respond. Please try again.' : error.message;
      reset();
      status.focus({ preventScroll: true });
    } finally {
      clearTimeout(timeout);
    }
  });
  update();
}

const result = document.querySelector('#checkout-result');
if (result) {
  const heading = document.querySelector('#checkout-heading');
  const message = document.querySelector('#checkout-message');
  const detail = document.querySelector('#checkout-detail');
  const retry = document.querySelector('#checkout-retry');
  const session = new URLSearchParams(window.location.search).get('session_id');
  let checking = false;
  async function checkPayment() {
    if (checking) return;
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(session || '')) {
      heading.textContent = 'Check your payment receipt.';
      message.textContent = 'There is no valid checkout reference in this link. We cannot confirm a donation from this page.';
      detail.textContent = 'Check your Stripe receipt or contact our team before making another payment.';
      return;
    }
    checking = true;
    retry.hidden = true;
    heading.textContent = 'Checking your gift.';
    message.textContent = 'We are checking the payment status with Stripe.';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch('/api/checkout-status?session_id=' + encodeURIComponent(session), { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error('Payment status unavailable');
      if (paymentIsConfirmed(data)) {
        heading.textContent = 'Thank you for your generosity.';
        message.textContent = 'Stripe has confirmed your donation. Your gift supports the ministry of Church of God Exodus.';
        if (data.currency === 'usd' && Number.isSafeInteger(data.amount_total) && data.amount_total > 0) {
          detail.textContent = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(data.amount_total / 100) + (data.mode === 'subscription' ? ' · First payment of your monthly gift' : ' · One-time gift');
        }
      } else {
        heading.textContent = 'Your payment is not confirmed yet.';
        message.textContent = 'Stripe has not reported a completed, paid donation for this checkout. Some payment methods take longer to process.';
        detail.textContent = 'Check your receipt or ask our team before making another payment.';
        retry.hidden = false;
      }
    } catch {
      heading.textContent = 'We could not check the payment status.';
      message.textContent = 'This does not mean your payment failed. Please check your Stripe receipt or contact our team before paying again.';
      detail.textContent = '';
      retry.hidden = false;
    } finally {
      checking = false;
      clearTimeout(timeout);
    }
  }
  retry.addEventListener('click', checkPayment);
  checkPayment();
}
