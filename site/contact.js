const uncertain = 'We could not confirm that your message was sent. Please call us or email info@exodusrecovery.org if you need help now.';
const messages = {
  invalid_contact:'Please check your name and contact details, then try again.',
  too_large:'Please keep your message brief and try again.',
  too_many_requests:'Please wait a few minutes before sending another message, or contact us by phone or email.',
  contact_unavailable:'We cannot send messages right now. Please call us or email info@exodusrecovery.org.',
};

export async function submitContact(data, { fetchImpl = globalThis.fetch, timeoutMs = 25000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl('/api/send-contact', {
      method:'POST', headers:{'Content-Type':'application/json', Accept:'application/json'},
      body:JSON.stringify(data), signal:controller.signal,
    });
    let result;
    try { result = await response.json(); } catch { throw new Error(uncertain); }
    if (!response.ok || result?.ok !== true) throw new Error(messages[result?.error?.code] || uncertain);
    return 'Thank you. Your message has been sent to our team. We will contact you using the details you provided.';
  } catch (error) {
    if ([uncertain,...Object.values(messages)].includes(error?.message)) throw error;
    throw new Error(uncertain);
  } finally { clearTimeout(timer); }
}

export function attachContactForm(doc, { send = submitContact, readData = form => Object.fromEntries(new FormData(form)) } = {}) {
  const form = doc.querySelector('#contact-form');
  if (!form) return;
  const find = selector => form.querySelector(selector);
  const name = find('#contact-name'), phone = find('#contact-phone'), email = find('#contact-email');
  const button = find('button[type="submit"]'), status = find('.form-status');
  const controls = [...form.querySelectorAll('input,select,textarea,button')];
  let sending = false;
  function preferredContact() {
    const preferPhone = find('[name="preferred-contact"]:checked').value === 'phone';
    phone.required = preferPhone;
    phone.setCustomValidity('');
    email.required = !preferPhone;
    find('#phone-optional').textContent = preferPhone ? '' : '(optional)';
    find('#email-optional').textContent = preferPhone ? '(optional)' : '';
  }
  doc.querySelectorAll('[data-for]').forEach(link => link.addEventListener('click', () => { find('#contact-for').value = link.dataset.for; }));
  doc.querySelectorAll('[data-interest]').forEach(link => link.addEventListener('click', () => {
    const message = find('#contact-message');
    if (!message.value) message.value = `I would like to learn more about ${link.dataset.interest.toLowerCase()}.`;
  }));
  form.querySelectorAll('[name="preferred-contact"]').forEach(input => input.addEventListener('change', preferredContact));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    name.value = name.value.trim(); phone.value = phone.value.trim(); email.value = email.value.trim();
    name.setCustomValidity(name.value ? '' : 'Please enter your name.');
    phone.setCustomValidity(phone.required && !phone.value ? 'Please enter a phone number so we can call you.' : '');
    if (!form.reportValidity()) return;
    const data = readData(form);
    sending = true;
    controls.forEach(control => { control.disabled = true; });
    form.setAttribute('aria-busy','true');
    button.textContent = 'Sending…';
    status.textContent = '';
    try {
      status.textContent = await send(data);
      form.reset();
      preferredContact();
    } catch (error) { status.textContent = error.message; }
    finally {
      sending = false;
      controls.forEach(control => { control.disabled = false; });
      form.removeAttribute('aria-busy');
      button.textContent = 'Send message';
      status.focus();
    }
  });
  form.addEventListener('input', () => {
    name.setCustomValidity(''); phone.setCustomValidity('');
    if (!sending) status.textContent = '';
  });
  preferredContact();
}

if (typeof document !== 'undefined') attachContactForm(document);
