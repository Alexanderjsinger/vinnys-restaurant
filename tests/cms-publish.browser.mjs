import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import { chromium } from "playwright";

function localWorker(password) {
  const root = path.resolve(".cloudflare/output/v0/workers/default");
  const bundle = path.join(root, "bundle");
  const { compatibilityDate, compatibilityFlags, assets } = JSON.parse(
    readFileSync(path.join(root, "worker.config.json"), "utf8"),
  );
  const modules = {};
  for (const file of readdirSync(bundle, { recursive: true })) {
    if (file.endsWith(".js")) {
      modules[file.split(path.sep).join("/")] = {
        type: "esm",
        contents: readFileSync(path.join(bundle, file), "utf8"),
      };
    }
  }

  // Use only local bindings. Miniflare discards its temporary D1 on disposal.
  return new Miniflare({
    host: "127.0.0.1",
    port: 0,
    cf: false,
    enableDevRegistry: false,
    workers: [{
      config: {
        name: "cms-test",
        compatibilityDate,
        compatibilityFlags,
        manifest: { mainModule: "index.js", modules },
        assets: { ...assets, directory: path.join(root, "assets"), hasUserWorker: true },
        env: {
          ASSETS: { type: "assets" },
          DB: { type: "d1", id: randomUUID() },
          ADMIN_PASSWORD: { type: "text", value: password },
        },
      },
      dev: {
        outboundService: { type: "fetcher", handler: () => Response.error() },
      },
    }],
  });
}

test("publish menu and event through the admin forms to signed-out guests", async (t) => {
  const password = randomUUID();
  const worker = localWorker(password);
  t.after(() => worker.dispose());
  const { origin } = await worker.ready;
  const db = await worker.getD1Database("DB");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());

  async function newPage() {
    const page = await browser.newPage({ baseURL: origin });
    page.setDefaultTimeout(10000);
    await page.route("**/*", route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    return page;
  }

  // browser.newPage creates an independent cookie jar for each page.
  const desktop = { width: 1280, height: 800 };
  const phone = { width: 390, height: 844 };
  const admin = await newPage();
  const guest = await newPage();
  await guest.setViewportSize(desktop);
  await admin.goto("/admin/login");
  await admin.getByLabel("Password").fill(password);
  await admin.getByRole("button", { name: "Sign in" }).click();
  await admin.waitForURL("/admin");

  async function save(form, button, result) {
    await form.getByRole("button", { name: button, exact: true }).click();
    await admin.waitForURL(result);
    await admin.locator(".banner-good").waitFor();
  }

  const burger = "VINNY'S BURGER";
  const item = admin.locator("form").filter({
    has: admin.locator(`input[name="name"][value="${burger}"]`),
  });
  const price = item.getByLabel("Price");
  await admin.goto("/admin/menu");
  const original = await price.inputValue();
  const edited = Number(original) === 19.75 ? "18.75" : "19.75";

  async function publishPrice(value) {
    await price.fill(value);
    await save(item, "Publish", "/admin/menu?saved=published");
    assert.equal(await price.inputValue(), value);
    const row = await db.prepare("SELECT price, status FROM menu_items WHERE name = ?").bind(burger).first();
    assert.deepEqual(row, { price: value, status: "published" });
  }

  async function checkPrice(value) {
    const expected = Number.isInteger(Number(value)) ? `$${Number(value)}` : `$${Number(value).toFixed(2)}`;
    await guest.goto("/menu#select-menu-lunch");
    const dish = guest.locator("#select-menu-lunch .menu-item").filter({ hasText: /Vinny's Burger/i });
    assert.equal(await dish.locator(".price").innerText(), expected);
    await guest.goto("/");
    const feature = guest.getByRole("region", { name: "Featured dish" });
    assert.match(await feature.locator("h3").innerText(), /Vinny's Burger/i);
    assert.equal(await feature.locator(".select-feature-price").innerText(), expected);
  }

  await checkPrice(original);
  try {
    await publishPrice(edited);
    await checkPrice(edited);
    await guest.setViewportSize(phone);
    await checkPrice(edited);
    t.diagnostic(`Menu and featured dish showed $${edited} after publish`);
  } finally {
    await admin.goto("/admin/menu");
    await publishPrice(original);
    await checkPrice(original);
    t.diagnostic(`Restored $${original} through admin`);
  }

  const title = `Disposable CMS event ${randomUUID().slice(0, 8)}`;
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const card = admin.locator("article").filter({ has: admin.locator(`input[name="title"][value="${title}"]`) });
  const event = db.prepare("SELECT status, starts_at FROM events WHERE title = ?").bind(title);

  async function checkEvent(published) {
    for (const url of ["/events", "/"]) {
      await guest.goto(url);
      const section = guest.locator(url === "/" ? ".home-events" : "main");
      if (published) {
        const upcoming = url === "/" ? section : section.getByRole("region", { name: "Upcoming" });
        const article = upcoming.locator("article").filter({ hasText: title });
        await article.getByRole("heading", { name: title }).waitFor();
        assert.equal(await article.locator(".event-date time").getAttribute("datetime"), `${date}T18:30`);
        assert.match(await article.innerText(), /Local test only/i);
      } else {
        await section.locator(".events-empty").waitFor();
        assert.equal(await section.getByText(title).count(), 0);
      }
    }
  }

  await admin.goto("/admin/events");
  const form = admin.locator('form:has(input[value="event-add"])');
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Date").fill(date);
  await form.getByLabel("Start").fill("18:30");
  await form.getByLabel("Description").fill("Local test only");
  try {
    await save(form, "Save draft", "/admin/events?saved=draft");
    assert.equal((await event.first()).status, "draft");
    await admin.goto("/admin/preview");
    await admin.getByRole("heading", { name: title }).waitFor();
    await checkEvent(false);
    t.diagnostic("Draft visible in preview and hidden from guests");

    await admin.goto("/admin/events");
    await save(card, "Publish", "/admin/events?saved=published");
    assert.deepEqual(await event.first(), { status: "published", starts_at: `${date}T18:30` });
    await checkEvent(true);
    await guest.setViewportSize(desktop);
    await checkEvent(true);
    t.diagnostic("Published event appeared on Events and Home");
  } finally {
    if (await event.first()) {
      await admin.goto("/admin/events");
      await card.getByLabel("Delete this event").check();
      await save(card, "Delete event", "/admin/events?saved=deleted");
      assert.equal(await event.first(), null);
      assert.equal(await card.count(), 0);
      await checkEvent(false);
      t.diagnostic("Deleted event through admin and verified absence in D1 and both guest views");
    }
  }

  await admin.getByRole("button", { name: "Log out" }).click();
  await admin.waitForURL("/admin/login");
});
