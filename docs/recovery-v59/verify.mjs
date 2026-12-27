// Run from the repository root after npm run build:vinext. No Cloudflare credentials needed.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Miniflare } from "miniflare";

const root = path.resolve(".cloudflare/output/v0/workers/default");
const bundle = path.join(root, "bundle");
const { name, compatibilityDate, compatibilityFlags, assets, env } = JSON.parse(
  readFileSync(path.join(root, "worker.config.json"), "utf8"),
);
assert.equal(name, "vinnys-bar-grill");
assert.equal(env.DB.id, "5bd8ee69-a229-4156-a6fa-166f55e3abcb");
assert.deepEqual(env.MEDIA, { type: "r2", name: "vinnys-bar-grill-media" });
assert.deepEqual(env.VINNYS_STAGING_DEMO_EVENTS, { type: "text", value: "1" });
assert.equal(env.ADMIN_PASSWORD.type, "secret");

const modules = {};
for (const file of readdirSync(bundle, { recursive: true })) {
  if (!file.endsWith(".js")) continue;
  modules[file.split(path.sep).join("/")] = {
    type: "esm",
    contents: readFileSync(path.join(bundle, file), "utf8"),
  };
}

// The staging hostname is only a request property passed to the in-process Worker.
// All resources are disposable and every outgoing subrequest is denied.
const local = new Miniflare({
  host: "127.0.0.1",
  port: 0,
  cf: false,
  enableDevRegistry: false,
  workers: [{
    config: {
      name: "local-recovery",
      compatibilityDate,
      compatibilityFlags,
      manifest: { mainModule: "index.js", modules },
      assets: { ...assets, directory: path.join(root, "assets"), hasUserWorker: true },
      env: {
        ASSETS: { type: "assets" },
        DB: { type: "d1", id: randomUUID() },
        MEDIA: { type: "r2", name: "local-recovery" },
        ADMIN_PASSWORD: { type: "text", value: randomUUID() },
        VINNYS_STAGING_DEMO_EVENTS: env.VINNYS_STAGING_DEMO_EVENTS,
      },
    },
    dev: { outboundService: { type: "fetcher", handler: () => Response.error() } },
  }],
});
const dispatch = (route) => local.dispatchFetch("https://vinnys-bar-grill.toastisadog.workers.dev" + route);
try {
  await local.ready;
  const records = readFileSync(new URL("./responses.sha256", import.meta.url), "utf8").trim().split("\n");
  assert.equal(records.length, 99);
  for (const line of records) {
    const [expected, route] = line.split("  ");
    const response = await dispatch(route);
    assert.equal(response.status, 200, route);
    if (["/", "/menu", "/about", "/gallery", "/contact"].includes(route)) {
      assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow", route);
      assert.equal(response.headers.get("cache-control"), "no-store", route);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, route);
  }
  console.log("All 99 response bodies match the v59 staging capture.");
  const db = await local.getD1Database("DB");
  const item = await db.prepare("SELECT id FROM menu_items WHERE status = 'published' LIMIT 1").first();
  assert.ok(item);
  await db.prepare("UPDATE menu_items SET name=? WHERE id=?").bind("Local <recovery> & sentinel", item.id).run();
  const menu = await (await dispatch("/menu")).text();
  assert.equal(menu.split("Local &lt;recovery&gt; &amp; sentinel").length - 1, 2);
  console.log("Both menu slots render escaped content from disposable local D1.");
} finally {
  await local.dispose();
}
