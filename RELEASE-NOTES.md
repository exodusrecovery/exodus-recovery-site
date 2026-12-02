# Exodus Recovery — production candidate

Prepared December 2, 2026. This code is a candidate for the existing Vercel site; the public domain has not been redeployed by this work.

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

## Contact form and Zoho

The form performs a native HTTPS POST to FormSubmit and is configured for **info@exodusrecovery.org**. The existing Zoho mailbox remains the destination. The form does not use the legacy SMTP handler or require a Zoho password in frontend code.

Fields include name, phone/email, preferred response channel, preferred language, who the inquiry is for, and an optional brief message. Default reCAPTCHA stays enabled; an empty honeypot provides an additional spam signal. There is no autoresponse.

**Preview activation and mailbox delivery confirmed on December 2, 2026.** The owner activated FormSubmit for https://exodus-recovery-design-2026.kostyaexodus.chatgpt.site/ and supplied a screenshot of an inquiry received at info@exodusrecovery.org in the existing Zoho mailbox. The delivered inquiry included the selected language and contact preference, and its Reply-To contained the submitted visitor email. This confirms that specific preview inquiry reached the mailbox; it does not yet verify every optional-field combination or the production domain. After moving to the main domain, check delivery from that origin and complete another activation only if FormSubmit requests it. The thank-you redirect alone is not proof of delivery.

The thank-you page intentionally does not claim that an email was delivered or read. The privacy page identifies FormSubmit, Zoho, payment processing and optional YouTube playback.

Official references:

- https://formsubmit.co/
- https://formsubmit.co/documentation
- https://formsubmit.co/help
- https://formsubmit.co/privacy.pdf
- https://www.zoho.com/privacy.html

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

The local preview serves the static website on port 4173. It deliberately returns a clear 503 for local `/api/` requests and does not create payments. API behavior is covered by injected mock tests. The contact form still points to the live external FormSubmit endpoint, so do not submit it during an offline UI-only test.

`vercel.json` uses Other (`framework: null`), `npm run build`, output directory `dist`, and the root `api/` functions. Keep Vercel's Root Directory at the repository root. The old catch-all SPA rewrite is removed because gallery, stories, video and return pages now exist as real static routes. Redirects preserve the old logo, gallery image, portrait and Feliks video URLs. The old social banner and before/after composite also remain available at their previous paths.

## Validation performed

- Production build completed.
- 20 payment contract, amount, redirect, privacy and status tests passed without real Stripe API calls in the tests.
- Checked local page links, anchor targets and JSON-LD across the generated pages.
- Checked mobile contact form at 295 CSS pixels of actual content width, language selector, required field switching, blank submission prevention, and language call dialog.
- Checked production donation choices, rejected zero amount, service-unavailable handling, missing payment reference, and direct gallery loading with 17 photos.
- Checked the existing live Stripe one-time and monthly checkout pages without completing a payment.
- Owner confirmed FormSubmit activation and actual mailbox delivery from the private preview on December 2, 2026.

## Deployment and remaining access

Original repository: `https://github.com/exodusrecovery/exodus-recovery-site`.
Base commit: `b82221c307b92e08f765b14103b5a009322eec62`.
Prepared branch: `redesign/exodus-2026`.

The owner successfully signed into the GitHub browser session. The remote branch `redesign/exodus-2026` was created, but both a media upload and a one-file upload stalled: GitHub's upload-job status request returned 404, and the branch still pointed to the unchanged base commit. CLI authentication could not finish because access to GitHub's API was unavailable in this execution environment. No replacement code or changes to the main domain were published through those attempts. The owner's Vercel session has not yet been verified.

The release includes `TRANSFER_TO_GITHUB.command` for running from the owner's Mac alongside the release files. It verifies the intended repository and a clean working tree, verifies that fetched `origin/main` still matches the reviewed base, restores the original video when using the compact package, builds and tests the unpacked release, then creates a new uniquely named branch, copies only the prepared files, then commits and pushes that new branch. It does not merge into main or change production. Run it with Bash; its optional first argument is the existing repository path. Its default is `~/Documents/exodus_recovery_ready_new`.

After that transfer, check the corresponding Vercel preview, verify delivery from that origin and Stripe return behavior, then promote the approved version. Preserve the existing production deployment for rollback.

Only approved website assets and reviewed source files are included in the standalone release package. Local environment files and backups are excluded. This does not remove older repository history or rotate previously exposed account credentials; those changes belong in the owners' account settings.

Vercel references:

- https://vercel.com/docs/project-configuration/vercel-json
- https://vercel.com/docs/functions/runtimes/node-js

## Compact download

The owner-only preview provides a compact ZIP. It omits only `site/assets/feliks-testimony.mp4`, a byte-identical copy of the original tracked `public/videos/feliks.mp4`. The transfer script restores that file from the verified Git base before building and checks its size and SHA-256. No additional video download or manual file copying is needed.
