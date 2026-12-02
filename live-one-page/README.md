# Vinny's live one-pager: recovered baseline

This directory preserves the customer-facing static site served by
https://vinnysbargrill.com/ on December 2, 2026. It is separate from the
Next.js/CMS application at the repository root.

- `site/` is the static site root. It contains the recovered homepage and
  publicly served dependencies: styles, scripts, fonts, SVGs, photos,
  robots.txt and sitemap.xml.
- The homepage retains its canonical URL, order destinations and existing
  GTM-5V44WTKZ loader. It does not include the earlier site-coded GA4 order
  events; GTM owns order tracking.
- The only edit made during recovery was removing a Cloudflare edge-injected
  script from the captured HTML. The order links are unchanged in this
  baseline.
- Cloudflare deployment dd2140c7 was identified from release history. This is
  a recovery from public responses, not the original upload ZIP or a guarantee
  that every unreferenced file from that ZIP was recovered. Cloudflare Worker
  settings, routes, headers configured outside the asset files, and secrets
  are not part of this snapshot.
- Preview locally with `python3 -m http.server 8000 --directory live-one-page/site`.
  Do not use the Next.js build to replace the current one-pager. Verify asset
  and interaction parity in an isolated preview before any future deployment.

`sha256sums.txt` records the recovered files, relative to this directory.

## Original ZIP verified

Alexander supplied the original static production ZIP after the recovery.
All 34 files recovered from public responses match their archive counterparts
byte for byte. The original ZIP also had `_headers` and three font license
files. Their original bytes are now restored in `site/`, giving the baseline
all 38 original files. The order-link change is not part of this baseline.

Original ZIP SHA-256:
`1ed643379bc2f91f71ff70c9da2be9eaf206685029b7df21e09153210b520408`
