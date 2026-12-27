# Staging Worker v59 recovery

Captured 2026-12-27 UTC from `vinnys-bar-grill.toastisadog.workers.dev`. This is a preservation branch. Do not use it as a release candidate or merge it wholesale into newer main.

## Provenance

- Worker `vinnys-bar-grill`, version `e7b9a50a-3baa-4fdb-892b-65de1c75f03a`, was serving 100% of traffic before and after capture.
- Base `1c2a2144203b658ccd035d5420a1eebb7a8799d5` matched 93 of the 96 application files in the deployed bundle's source maps. The other three files were recovered verbatim from those maps. They are `src/middleware.ts`, `src/lib/staging-design.ts` and `src/lib/staging-menu.ts`. The deployment has no Git SHA annotation. This establishes file parity within that set, not the original commit or build environment.
- All 97 identified paths under `public/staging-design/` were recovered. They include five HTML pages, 16 stylesheets, one script, 47 fonts and 28 images. Two shared images already in Git matched the served files.
- HTML was captured through the five public routes because the middleware blocks direct template access. The four non-menu responses are saved unchanged. The two rendered lunch menus were identical. The recovered menu template wraps each published block in the original renderer's opening and closing comment markers. Its fallback therefore contains the public menu as captured. The original fallback, including behavior when D1 is unavailable, cannot be verified. Review the fallback for stale prices before reusing it. Existing whitespace in captured HTML is intentional.
- The Cloudflare configuration records the observed `MEDIA` R2 binding to `vinnys-bar-grill-media`, `DB` D1 ID `5bd8ee69-a229-4156-a6fa-166f55e3abcb`, `ASSETS`, the admin secret declaration and `VINNYS_STAGING_DEMO_EVENTS="1"`. No credential values, private database records, R2 objects or raw Worker bundles are in this recovery. The R2 binding was verified through metadata only.
- The custom staging host still overrides `/`, `/menu`, `/about`, `/gallery` and `/contact`. Events and CMS changes from later commits were deliberately excluded.

## Reproduce the offline comparison

From the repository root with the lockfile dependencies installed, run the following without Cloudflare credentials. The build may download fonts. The verification script uses the project's Miniflare installation, isolated temporary D1 and R2, and denied outbound Worker requests. It never deploys or queries Cloudflare.

```sh
sha256sum --check --quiet docs/recovery-v59/source.sha256
npm run typecheck
npm run build:vinext
node docs/recovery-v59/verify.mjs
```

The source manifest covers the 96 mapped application files. The response manifest holds SHA-256 hashes for decoded public HTTP response bodies, keyed by route. The verifier dispatches requests locally with the staging hostname, checks all 99 hashes and the five pages' noindex and no-store headers, then changes a synthetic menu entry in temporary D1 and checks both escaped outputs. No restore of a live database is needed.

## Capture results

All 99 response bodies matched, including the five rendered pages. The local D1 change reached both menu slots. Typecheck and the Vinext build passed. The local Node suite passed 67 tests with two optional wordmark PNG checks skipped. The test that calls live SEO endpoints was excluded. No live forms, admin operations, uploads or database changes were exercised.

For visual comparison, Chromium 156 rendered the staging GET captures and the local Worker responses in separate fresh contexts, with the same hostname, reduced motion, device scale 1 and all networking intercepted. Images were loaded eagerly and fonts awaited. The ten full-page comparisons had zero differing pixels. No broken images, font loading errors or page exceptions were observed. These checks cover initial rendered states in Chromium. Motion, other browsers, live data changes, form delivery and production behavior remain unverified.

| Route | Desktop 1440 × 960 | Phone 390 × 844 |
| --- | --- | --- |
| / | Exact | Exact |
| /menu | Exact | Exact |
| /about | Exact | Exact |
| /gallery | Exact | Exact |
| /contact | Exact | Exact |
