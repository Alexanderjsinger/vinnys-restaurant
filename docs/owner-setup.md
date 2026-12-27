# Owner setup — Vinny’s Bar & Grill

Plain-language steps for finishing Phase 2.5. **Do not paste API keys into chat, git, or screenshots.**

## 1. Cloudflare R2 (photo uploads)

The staging Worker already has the `MEDIA` binding to `vinnys-bar-grill-media`.
The integration branch preserves this existing bucket in `cloudflare.config.ts`.
Keep the bucket private. No bucket creation or data transfer is needed for this integration.
Binding metadata alone does not verify uploads or access to individual objects.

For authorized uploads, **Admin → Photos** accepts JPEG, PNG, WebP and GIF files
under 4 MB with alt text. Existing static photos in `/photos/` and `/hero/` are independent of R2.

Events photo fields do **not** accept `/media/<id>`. Use a direct `https://` image URL
(not a Google Drive or share/view page), a static `/events/…` path from the site folder,
or leave the photo blank.

## 2. Resend (email when someone sends a party note) — BLOCKED until secrets exist

Party notes are **always saved** in the database even when email is off.

1. Create an account at [Resend](https://resend.com/).
2. Add and **verify** a sending domain (or use Resend’s onboarding sender only for tests).
3. Create an API key.
4. Choose the From address (must be allowed by Resend), for example `notes@your-domain.com`.
5. In Cloudflare → Workers → `vinnys-bar-grill` → Settings → Variables / Secrets, set:
   - `RESEND_API_KEY`
   - `RESEND_FROM`
6. Redeploy after secrets are attached (and after `cloudflare.config.ts` declares those secrets if your deploy tool requires it).
7. In **Admin → Place**, set the restaurant email or Notify email to the address that should receive party notes.
8. Open **Admin → Party inquiries** and use **Retry failed notifications** once for any notes queued while email was off.

The admin will say a notification was “accepted by Resend” when Resend’s API accepts the message. That is **not** a guarantee it landed in the inbox.

## 3. Admin password

- Production: Cloudflare Worker secret `ADMIN_PASSWORD` (already used for login).
- Local: copy `.env.example` to `.env.local` and set your own password. Never commit `.env.local`.

## 4. Business information to approve before domain cutover

| Item | Current state | Owner action |
| --- | --- | --- |
| Restaurant name | Vinny’s Bar & Grill | Confirm |
| Address | 705 W. Cross St., Ypsilanti, MI 48197 | Confirm |
| Phone | 734-905-7051 (confirmed in CMS) | Confirm |
| Weekly hours | Present but marked **unconfirmed** | Confirm in Admin → Place |
| Holiday hours | None unless you add them | Add when needed |
| Toast ordering URL | Set in CMS | Confirm still correct |
| Reservations | Call only (`none` provider) | Confirm |
| Notify / place email | Interim notify address seeded; unconfirmed | Set final business email |
| Events | Empty on public site (good) | Add real events only; optional photo = direct https image URL (or blank) until R2 event paths are enabled |
| Birthday list | Closed | Keep closed until offer + DOB + opt-out exist |
| Photos | Repo stock / venue images | Replace with owner-approved photos when R2 is on |

## 5. Production launch prerequisites (not done in Phase 2.5)

- [ ] R2 enabled and media smoke-tested
- [ ] Resend verified and a test party note accepted
- [ ] Hours and emails confirmed
- [ ] Backup taken (see `docs/d1-backup-recovery.md`)
- [ ] Explicit approval to deploy latest `main` (includes security headers)
- [ ] DNS cutover for vinnysbargrill.com (separate decision — **do not change DNS until ready**)

## 6. What not to do

- Do not put secrets in the git repository.
- Do not enable paid Cloudflare products without understanding billing.
- Do not point the real domain until the checklist above is done.
