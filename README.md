# Vinny's Bar & Grill

Restaurant site for Vinny's Bar & Grill in Ypsilanti (repo: `Alexanderjsinger/vinnys-restaurant`). Intended to replace the GoDaddy one-pager at vinnysbargrill.com once DNS is pointed at a host running this app.

**This project does not change DNS for vinnysbargrill.com.**

Phase 2 / 2.5 docs live under [`docs/`](docs/) (`phase-2-status.md`, `phase-2-5-audit.md`, `owner-setup.md`, `d1-backup-recovery.md`).

Agent roles and the default Engineer → UX + QA → Coordinator → Product Owner loop: [`docs/agent-workflow.md`](docs/agent-workflow.md), [`docs/project-context.md`](docs/project-context.md), and [`.cursor/agents/`](.cursor/agents/).

## Run

Requirements: Node.js 22 or newer, and build tools for `better-sqlite3` (`python3`, `make`, `g++`, and SQLite headers).

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000

`.env.example` contains `ADMIN_PASSWORD=local-dev-only-change-me` for local development only. Change that password before the site is reachable by anyone else. Do not commit `.env.local` or deploy the example password.

Production-style local run (Next):

```bash
npm run build
npm start
```

Cloudflare / Vite production build (documented Phase 2 path):

```bash
npm run build:vinext
```

Checks used in CI:

```bash
npm run typecheck
npm test
npm run ci
```

Homepage image-frame / CTA smoke coverage is in `tests/homepage-layout.test.mjs`. Manual visual checklist: [`docs/homepage-visual-qa.md`](docs/homepage-visual-qa.md).

### Local CMS publishing check

After `npm ci`, run the optional browser regression from the repository root.

```bash
npx playwright install chromium
npm run test:cms
```

If Chromium is already installed, set `CHROMIUM_PATH` to its executable and skip the browser install.
The check builds Vinext and runs the Worker on loopback with a fresh Miniflare D1 database
and a generated admin password. It supplies its own bindings and blocks external requests.
No Cloudflare account, existing database, or admin credentials are needed.

The browser visits the standard application on loopback. Additional requests within
Miniflare use the staging hostname to check the recovered menu layouts and published
events at `/events` and on the [custom staging homepage](docs/demo-events-preview.md).
The staging test checks the three-event limit in both layouts. The standard
homepage remains covered by the loopback browser checks below.

The test publishes a price through the admin form, checks the lunch menu and homepage,
and restores the original price. It then follows one disposable event through the admin
forms and checks the same D1 row, admin preview and signed-out desktop and phone views.

| Admin action | Expected result |
| --- | --- |
| Save a new draft with an end before its start | The alert asks for a later end time or a blank field. D1 stays empty. |
| Save draft | Preview shows the event. Guests cannot see it. |
| Save a draft with `/media/1` | The photo error appears and the entire draft stays unchanged. |
| Publish with a direct HTTPS photo | The image loads in admin, preview, Upcoming and the homepage with the event title as alt text. |
| Replace the photo with a share page | The photo error appears and the original image stays published. |
| Edit and publish again | Upcoming and the homepage show the revised date, 7:15–8:45 p.m. ET and $12.50 once. D1 stores the price as `12.50`. |
| Clear Date or Start and click Publish | Chromium blocks each submission. Reloading restores the published values. |
| Submit an impossible date, invalid start or invalid end | The admin alert identifies the field to correct and explains that the event was not saved. An invalid end time can also be cleared. |
| Set the end equal to or before the start | The alert asks for a later end time on the same day or a blank end time. |
| Enter `free`, `-1` or `12.345` as the price | The price alert appears and the published $12.50 remains. |
| Archive | The event remains in admin and disappears from preview and public pages. |
| Restore draft | Preview shows the edits again. Guests still cannot see the event. |
| Republish | Upcoming and the homepage show the edited event again. |
| Set the next step to a URL, then a phone number | The event shows one link with the expected HTTPS or `tel:` destination. Only the phone link has phone-click tracking. |
| Clear the next step | The previous link and its label disappear. |
| Submit an invalid next step | The next-step error appears and the published record stays unchanged. |
| Change the date to last week and publish | The event moves to Earlier on `/events` and leaves Upcoming, the homepage and preview. |
| Delete | The event disappears from D1, admin, preview and both public pages. |

For values the native controls cannot represent (`2099-02-29`, `25:00` and `20:60`),
the test replaces one field during the Publish form's `formdata` event. Each
rejection must preserve the entire D1 row, including timestamps. The test rechecks
the admin form, preview, Events and homepage after each attempt.

Playwright serves an existing local WebP at the test photo URL. It verifies image
decoding and inspects link destinations without opening a website or dialing a number.
Cleanup runs through the admin interface even if a visibility assertion fails.
This local check leaves E6 owner acceptance open.

Optional Vite local preview:

```bash
npm run dev:vinext
```

Set `ADMIN_PASSWORD` in the server environment. Set `COOKIE_SECURE=true` only when the site is served over HTTPS. Leave it false for `http://localhost`, or the sign-in cookie will not stick.

The admin session lasts 12 hours.

## Edit content

Sign in at `/admin`.

| Screen | What it changes |
| --- | --- |
| Place | Name, address, phone, email, hours, homepage copy |
| Menu | Categories and items (draft / publish) |
| Events | Title, start, optional end, price, status |
| Inquiries | Private-party notes from the public form |
| Media | Photo upload (requires R2 when enabled) |

Saves go into `data/site.sqlite` for local Next/SQLite. On Cloudflare Workers, D1 is the live store. Party inquiries live in the same database — treat it as private.

The party form stores name, email, date, party size, and message. Email notify is optional and needs Resend secrets when enabled.

## Toast ordering URL

Admin → Place / ordering settings. Public Order buttons use the CMS Toast URL. An empty URL hides Order; `/order` tells the guest to call.

## DNS

Running, building, or editing this site does not change DNS for vinnysbargrill.com.
