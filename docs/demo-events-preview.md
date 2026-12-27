# Demo week preview

The standard application homepage and `/events` can display five in-memory Monday–Friday concepts. No D1 records are created, edited, archived, or deleted; the existing registered demo row remains intact. Other public pages and admin continue using their normal data sources.

## Local development

`VINNYS_DEMO_EVENTS=1` in the gitignored `.env.local` enables concepts during `next dev`. Restart the server if the flag changes. This local flag cannot enable concepts in a production build.

## Staging Worker

`cloudflare.config.ts` sets `VINNYS_STAGING_DEMO_EVENTS` to `"0"` for owner acceptance. With this build, `/events` reads published events from D1. The setting leaves stored events intact.

On the staging hostname the [recovered v59 design](https://github.com/Alexanderjsinger/vinnys-restaurant/tree/cef1fee14a9186a4bb44383d52947add65307405/docs/recovery-v59) serves `/`, `/menu`, `/about`, `/gallery` and `/contact` through `src/middleware.ts`. The menu renders published items into both layouts. The custom homepage reads public CMS events independently of the demo switch.

Both recovered layouts show up to three published, non-sample events after the Menu, About and Order tiles, before Our Story. This keeps the original hero, navigation and entry points in place. The list follows `/events` in Detroit time, including an event through its end minute (or start minute if no end is set). Earliest starts come first, with event ID breaking ties. The section disappears when the list is empty or unavailable. The All events link opens `/events`.

To restore the five preview concepts on the staging `/events` route, set the binding to `"1"` in a separately approved deployment. Demo mode also requires the request Host to exactly match `vinnys-bar-grill.toastisadog.workers.dev`; custom domains and other Workers hosts use real published events even if the switch is enabled. Do not substitute forwarded-host headers. This scopes display behavior, not private access: anyone visiting staging can see the mockups.

In demo mode, the standard homepage and `/events` show a small “Concept preview · illustrative dates and times” label alongside the calendar introduction instead of a boxed demo banner. All five concepts appear on the standard homepage. Dates use next Monday–Friday in Detroit calendar terms; 19:00–21:00 is illustrative only. No prices, real hosts, prizes, specials, booking links or performers are asserted.

Changing the binding requires a deployment through `npm run ci && npm run deploy:vinext`. Workers Builds stays disconnected.

Concepts: Monday Trivia & Table Games; Tuesday Acoustic Evenings; Wednesday Open Mic at Vinny’s; Thursday Themed Dinner Night; Friday Game Night at Vinny’s.

E6 HOLD remains unchanged. This is visual fixture coverage, not CMS acceptance or event scheduling approval.

Trivia and Open Mic mockups use the owner-supplied local images `/events/demo-trivia.webp` and `/events/demo-open-mic.webp`. Other concepts intentionally have no photo. Image assignments exist only in the in-memory fixtures and do not modify CMS rows.

## Recovered homepage verification · 2026-12-27 UTC

| Decision | Choice and reason | Trade-off |
| --- | --- | --- |
| Placement | Keep the hero and primary links first. Insert the same event list before Our Story in each layout. | Guests scroll past the destination tiles to see the calendar. |
| Presentation | Use the recovered type, amber dates and open rows. Stack details and photos on phones. | Long descriptions can make a row taller. |
| Empty or unavailable calendar | Omit the section and keep the original page intact. | The homepage alone cannot distinguish an empty list from a failed read. |

Local Chromium checks used disposable D1 fixtures with reduced motion. Three events were visible without horizontal overflow at widths 320, 390, 767, 768, 1280, 1440 and 1920 px. At 390 × 844 and 1440 × 960 the empty page matched the v59 screenshot pixel for pixel. The same comparison passed after removing the added section from a populated page. No live acceptance or deployment is implied.
