# Demo week preview

The standard application homepage and `/events` can display five in-memory Monday–Friday concepts. No D1 records are created, edited, archived, or deleted; the existing registered demo row remains intact. Other public pages and admin continue using their normal data sources.

## Local development

`VINNYS_DEMO_EVENTS=1` in the gitignored `.env.local` enables concepts during `next dev`. Restart the server if the flag changes. This local flag cannot enable concepts in a production build.

## Staging Worker

`cloudflare.config.ts` sets `VINNYS_STAGING_DEMO_EVENTS` to `"0"` for owner acceptance. With this build, `/events` reads published events from D1. The setting leaves stored events intact.

On the staging hostname the [recovered v59 design](https://github.com/Alexanderjsinger/vinnys-restaurant/tree/cef1fee14a9186a4bb44383d52947add65307405/docs/recovery-v59) serves `/`, `/menu`, `/about`, `/gallery` and `/contact` through `src/middleware.ts`. The menu renders published items into both layouts. The custom homepage still serves the recovered HTML without an event listing. The three-event limit applies to the standard application homepage only. Integrating events into the custom homepage is a separate phase.

To restore the five preview concepts, set the binding to `"1"` in a separately approved deployment. Demo mode also requires the request Host to exactly match `vinnys-bar-grill.toastisadog.workers.dev`; custom domains and other Workers hosts use real published events even if the switch is enabled. Do not substitute forwarded-host headers. This scopes display behavior, not private access: anyone visiting staging can see the mockups.

In demo mode, the standard homepage and `/events` show a small “Concept preview · illustrative dates and times” label alongside the calendar introduction instead of a boxed demo banner. All five concepts appear on the standard homepage. Dates use next Monday–Friday in Detroit calendar terms; 19:00–21:00 is illustrative only. No prices, real hosts, prizes, specials, booking links or performers are asserted.

Changing the binding requires a deployment through `npm run ci && npm run deploy:vinext`. Workers Builds stays disconnected.

Concepts: Monday Trivia & Table Games; Tuesday Acoustic Evenings; Wednesday Open Mic at Vinny’s; Thursday Themed Dinner Night; Friday Game Night at Vinny’s.

E6 HOLD remains unchanged. This is visual fixture coverage, not CMS acceptance or event scheduling approval.

Trivia and Open Mic mockups use the owner-supplied local images `/events/demo-trivia.webp` and `/events/demo-open-mic.webp`. Other concepts intentionally have no photo. Image assignments exist only in the in-memory fixtures and do not modify CMS rows.
