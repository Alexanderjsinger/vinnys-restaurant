import { bindings, defineConfig, defineWorker } from "cf/config";

// Production/staging D1: vinnys-bar-grill (5bd8ee69-a229-4156-a6fa-166f55e3abcb).
// Do not point a preview worker at this binding if you need isolated test data.
//
// The staging Worker uses the existing R2 media bucket. Local tests use disposable bindings.
// Notification credentials remain unset (see docs/owner-setup.md).

export default defineConfig({
  worker: defineWorker({
    name: "vinnys-bar-grill",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-08",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        name: "vinnys-bar-grill",
        id: "5bd8ee69-a229-4156-a6fa-166f55e3abcb",
      }),
      MEDIA: bindings.r2({ name: "vinnys-bar-grill-media" }),
      ADMIN_PASSWORD: bindings.secret(),
      // Show published CMS events on staging during owner acceptance.
      VINNYS_STAGING_DEMO_EVENTS: bindings.text("0"),
    },
  }),
});
