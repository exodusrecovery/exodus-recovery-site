# Exodus Recovery — production candidate

Prepared December 2, 2026. The approved redesign at e6a8402 was published to the existing main domain after Preview validation. The direct contact form update is prepared separately for validation before publication.

## What is included

The website is a responsive, static multipage site in `site/`, with the authentic Exodus logo, supplied community photographs, gallery, individual stories, videos, program information, family support, admissions, FAQ, contact form and donation return pages. All visible content is in English except the Russian and Ukrainian language labels. Feliks, Andrey, Jessica, and Dahlia have individual story pages. Dahlia's seven-paragraph original testimony and three original photographs are preserved, including the time references as originally shared.

The office address is explicitly identified as **11 Franklin Ave, Feasterville-Trevose, PA 19053**. It is not presented as the program's residential location. The copy describes voluntary donations without claiming that admission is free or that donations are mandatory. The owner reconfirmed the program duration on December 2, 2026: 6 months in the core residential program plus 12 months of adaptation, for 18 months total.

Contact options:

| Language | Telephone |
| --- | --- |
| English | +1 571 982 2395 |
| Russian | +1 445 500 8065 |
| Ukrainian | +1 445 500 8065 |

The mobile call button opens a language choice. These are direct telephone links. No toll-free number, IVR, forwarding account, paid telephone subscription or business hours have been provisioned.

## Direct contact form update — December 2, 2026

The form now posts to the same-site `/api/send-contact` handler. Visitors stay on the website and see confirmation after Zoho SMTP accepts the message for the configured recipient. No FormSubmit activation, reCAPTCHA, external page, or visitor email confirmation is involved. SMTP acceptance is not proof the email was read or passed mailbox filtering.

The existing Production-scoped `ZOHO_SMTP_HOST`, `ZOHO_SMTP_PORT`, `ZOHO_SMTP_USER`, `ZOHO_SMTP_PASS`, and `CONTACT_TO_EMAIL` settings stay server-side. No environment files are needed for the local build or tests. Name and the preferred contact channel are required; the other contact method and a message are optional. Reply-To is set only for a valid visitor email. Sender, recipient, and subject are controlled by the server.

Validation, a honeypot, origin checks, and a bounded per-instance request throttle run without visitor challenges. The throttle is best-effort and not a distributed rate limit. SMTP errors and credentials are not exposed or logged. A failed or uncertain request keeps the form contents and offers direct contact options. The privacy notice describes the current Vercel and Zoho flow.

## Donations

`POST /api/create-checkout-session` supports one-time USD donations in integer cents and the five existing monthly Stripe Price IDs. Validation rejects unsupported amounts, prices and extra client fields. Return URLs come from server configuration, not browser headers.

`GET /api/checkout-status?session_id=...` returns only status, payment_status, mode, amount_total and currency. A donation is shown as confirmed only when `status === 'complete'` and `payment_status === 'paid'`. The frontend does not accept arbitrary checkout redirect hosts, and invalid/failed/uncertain payments do not produce a false success message.

Server configuration, managed only in Vercel:

- `STRIPE_SECRET_KEY`: the existing account's current server-side Stripe key. Never add it to source files or chat.
- `DOMAIN`: `https://www.exodusrecovery.org`. The API defaults to this origin when unset. For a Vercel preview checkout test, set the preview-scoped DOMAIN to that preview's HTTPS origin if you want the return page there.

The existing public website was checked in a browser: its $25 one-time checkout and $25/month checkout both reached Stripe with the expected merchant. No card information was entered; no payment or subscription was completed. These observations verify the existing live integration, not deployment of this new code. A completed payment and its return flow have not been tested for this replacement. A controlled Stripe test-mode check requires matching test-mode prices as well as a test-mode key; the existing monthly Price IDs are live configuration. Do not substitute a test key alone or charge a real card during a preview check.

## Build and local preview

The build uses Node's standard library. Existing dependency versions and the lockfile are retained for the Vercel functions.

```sh
npm run build
npm test
npm run dev
```

The local preview serves the static website on port 4173. It deliberately returns a clear 503 for local `/api/` requests and does not create payments. API behavior is covered by injected mock tests. The local preview does not send contact messages. Contact handler tests use injected mail transports and never send real email.

`vercel.json` uses Other (`framework: null`), `npm run build`, output directory `dist`, and the root `api/` functions. Keep Vercel's Root Directory at the repository root. The old catch-all SPA rewrite is removed because gallery, stories, video and return pages now exist as real static routes. Redirects preserve the old logo, gallery image, portrait and Feliks video URLs. The old social banner and before/after composite also remain available at their previous paths.

## Validation performed

- Production build completed.
- 20 payment contract, amount, redirect, privacy and status tests passed without real Stripe API calls in the tests.
- Checked local page links, anchor targets and JSON-LD across the generated pages.
- Checked mobile contact form at 295 CSS pixels of actual content width, language selector, required field switching, blank submission prevention, and language call dialog.
- Checked production donation choices, rejected zero amount, service-unavailable handling, missing payment reference, and direct gallery loading with 17 photos.
- Checked the existing live Stripe one-time and monthly checkout pages without completing a payment.
- Owner confirmed FormSubmit activation and actual mailbox delivery from the private preview on December 2, 2026.

## Deployment history and rollout

Repository: `https://github.com/exodusrecovery/exodus-recovery-site`.
The original redesign e6a8402 was checked on Vercel Preview, then published through main. Both existing Vercel projects remain in place; `exodus_recovery_ready_new` serves the main custom domain. Official GitHub CLI and Vercel CLI sign-in are configured.

The backup branch `backup/exodus-before-redesign-20261202-141714` is preserved. The transfer command has already completed its purpose; do not run it again. Contact changes are built and tested separately, deployed to Preview, then checked with Production SMTP settings on a staged deployment that does not receive custom domains. Promote main only after those checks pass.

Direct contact validation: 37 tests pass, including the existing 20 donation tests. Production SMTP connection and authentication succeeded without sending an email. A single owner-authorized test inquiry will verify actual receipt before publication.

Environment files and backups are excluded from all prepared source changes.

## Compact download

The owner-only preview provides a compact ZIP. It omits only `site/assets/feliks-testimony.mp4`, a byte-identical copy of the original tracked `public/videos/feliks.mp4`. The transfer script restores that file from the verified Git base before building and checks its size and SHA-256. No additional video download or manual file copying is needed.
