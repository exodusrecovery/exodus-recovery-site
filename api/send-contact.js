import { ContactError, CONTACT_SUCCESS, CONTACT_UNCERTAIN, allowedContactOrigin, contactMail, createContactLimiter, createContactSender, validateContact } from '../lib/contact.js';

export function createContactHandler({ env = process.env, sendMail = createContactSender(env), allowRequest = createContactLimiter() } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const native = !String(req.headers?.accept || '').includes('application/json');
    const reply = (status, payload) => {
      if (!native) return res.status(status).json(payload);
      if (status === 200) { res.setHeader('Location', '/contact/received/'); return res.status(303).end(); }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      // All copy is controlled here; never echo visitor input or SMTP errors.
      return res.status(status).send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contact Exodus Recovery</title><link rel="stylesheet" href="/styles.css"><main class="container section"><h1>We could not complete your request.</h1><p>${payload.error.message}</p><p><a href="mailto:info@exodusrecovery.org">Email our team</a> · <a href="tel:+15719822395">Call in English</a> · <a href="tel:+14455008065">Русский / Українська</a></p><p><a href="/#contact">Back to the contact form</a></p></main></html>`);
    };
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(405, {error:{code:'method_not_allowed',message:'Please use the contact form to send a message.'}});
    }
    try {
      if (!allowedContactOrigin(req.headers?.origin, env)) throw new ContactError(403, 'invalid_origin', 'Please open the contact form on our website and try again.');
      const type = String(req.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!['application/json','application/x-www-form-urlencoded'].includes(type)) throw new ContactError(415, 'unsupported_content', 'Please use the contact form to send a message.');
      if (Number(req.headers?.['content-length']) > 16000) throw new ContactError(413, 'too_large', 'Please keep your message brief and try again.');
      let body = req.body;
      if (typeof body === 'string') {
        if (Buffer.byteLength(body) > 16000) throw new ContactError(413, 'too_large', 'Please keep your message brief and try again.');
        if (type === 'application/json') {
          try { body = JSON.parse(body); } catch { throw new ContactError(400, 'invalid_contact', 'Please check your contact details and try again.'); }
        } else {
          const pairs = [...new URLSearchParams(body)];
          if (new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new ContactError(400, 'invalid_contact', 'Please check your contact details and try again.');
          body = Object.fromEntries(pairs);
        }
      }
      const value = validateContact(body);
      if (value.spam) return reply(200, {ok:true, message:CONTACT_SUCCESS});
      const ip = req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
      if (!allowRequest(ip)) {
        res.setHeader('Retry-After','900');
        throw new ContactError(429,'too_many_requests','Please wait a few minutes before sending another message, or contact us by phone or email.');
      }
      const mail = contactMail(value, env);
      const result = await sendMail(mail);
      if (!result?.accepted?.some(address => String(address).toLowerCase() === mail.to.toLowerCase())) throw new Error('Recipient not accepted');
      return reply(200, {ok:true, message:CONTACT_SUCCESS});
    } catch (error) {
      const known = error instanceof ContactError;
      return reply(known ? error.status : 502, {error:{code:known ? error.code : 'send_unconfirmed', message:known ? error.message : CONTACT_UNCERTAIN}});
    }
  };
}

export default createContactHandler();
