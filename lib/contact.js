import { createHash, randomBytes } from 'node:crypto';

export const CONTACT_SUCCESS = 'Thank you. Your message has been sent to our team. We will contact you using the details you provided.';
export const CONTACT_UNCERTAIN = 'We could not confirm that your message was sent. Please call us or email info@exodusrecovery.org if you need help now.';
const emailPattern = /^[^\s<>(),;:"\\\[\]]+@[^\s<>(),;:"\\\[\]]+\.[^\s<>(),;:"\\\[\]]+$/;
const fields = { name:100, phone:30, email:254, message:1500, 'preferred-contact':5, 'preferred-language':9, 'reaching-out':9, _honey:200 };

export class ContactError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function validateContact(body) {
  const invalid = () => { throw new ContactError(400, 'invalid_contact', 'Please check your name and contact details, then try again.'); };
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid();
  if (Object.keys(body).some(key => !Object.hasOwn(fields, key))) invalid();
  const value = {};
  for (const [key, max] of Object.entries(fields)) {
    const raw = body[key] ?? '';
    if (typeof raw !== 'string' || raw.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) invalid();
    if (key !== 'message' && /[\r\n]/.test(raw)) invalid();
    value[key] = raw.trim();
  }
  if (value._honey) return { spam:true };
  if (!value.name || !['phone','email'].includes(value['preferred-contact']) ||
      !['English','Russian','Ukrainian'].includes(value['preferred-language']) ||
      !['myself','loved-one','general'].includes(value['reaching-out'])) invalid();
  if (value.email && !emailPattern.test(value.email)) invalid();
  if (value.phone && (!/^[+\d\s().x-]+$/i.test(value.phone) || value.phone.replace(/\D/g,'').length < 7)) invalid();
  if (!value[value['preferred-contact']]) invalid();
  return value;
}

export function allowedContactOrigin(origin, env) {
  const allowed = new Set(['https://www.exodusrecovery.org', 'https://exodusrecovery.org']);
  for (const hostname of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) {
    if (typeof hostname === 'string' && /^[a-z0-9.-]+\.vercel\.app$/i.test(hostname)) allowed.add(`https://${hostname}`);
  }
  return typeof origin === 'string' && allowed.has(origin);
}

// Best-effort per-instance throttle. No visitor details are retained in the keys.
export function createContactLimiter({ now = Date.now, limit = 5, windowMs = 15*60*1000, maxEntries = 10000 } = {}) {
  const entries = new Map();
  const salt = randomBytes(32);
  return ip => {
    const time = now();
    for (const [key, entry] of entries) if (entry.expires <= time) entries.delete(key);
    const key = createHash('sha256').update(salt).update(String(ip)).digest('hex');
    const entry = entries.get(key);
    if (entry) { if (entry.count >= limit) return false; entry.count++; return true; }
    if (entries.size >= maxEntries) return false;
    entries.set(key, { count:1, expires:time+windowMs });
    return true;
  };
}

export function contactMail(value, env) {
  const sender = env.ZOHO_SMTP_USER;
  const recipient = env.CONTACT_TO_EMAIL || sender;
  if (!sender || !recipient || !emailPattern.test(sender) || !emailPattern.test(recipient) || !env.ZOHO_SMTP_PASS) {
    throw new ContactError(503, 'contact_unavailable', 'We cannot send messages right now. Please call us or email info@exodusrecovery.org.');
  }
  const reaching = { myself:'For myself', 'loved-one':'For someone I love', general:'General question' };
  return {
    from:{name:'Exodus Recovery website', address:sender}, to:recipient,
    ...(value.email ? { replyTo:{ name:value.name, address:value.email } } : {}),
    subject:'New Exodus Recovery website inquiry',
    text:[`Name: ${value.name}`, `Preferred contact: ${value['preferred-contact']}`, `Phone: ${value.phone || 'Not provided'}`, `Email: ${value.email || 'Not provided'}`, `Preferred language: ${value['preferred-language']}`, `Reaching out: ${reaching[value['reaching-out']]}`, '', 'Message:', value.message || 'No additional message.'].join('\n'),
    disableFileAccess:true, disableUrlAccess:true,
  };
}

export function createContactSender(env) {
  return async mail => {
    const { default:nodemailer } = await import('nodemailer');
    const port = Number(env.ZOHO_SMTP_PORT || 465);
    if (![465,587].includes(port)) throw new ContactError(503, 'contact_unavailable', CONTACT_UNCERTAIN);
    const transport = nodemailer.createTransport({
      host:env.ZOHO_SMTP_HOST || 'smtppro.zoho.com', port, secure:port===465,
      requireTLS:port!==465,
      auth:{user:env.ZOHO_SMTP_USER,pass:env.ZOHO_SMTP_PASS},
      connectionTimeout:8000, greetingTimeout:8000, socketTimeout:12000,
    });
    try { return await transport.sendMail(mail); }
    finally { transport.close(); }
  };
}
