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

test("verify menu publishing and the event lifecycle through the admin forms", async (t) => {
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

  const tag = randomUUID().slice(0, 8);
  const now = Date.now();
  // Use dates a week away so runs near Detroit midnight still classify consistently.
  const dateIn = days => new Date(now + days * 86_400_000).toISOString().slice(0, 10);
  const initial = {
    title: `Disposable CMS event ${tag}`,
    blurb: "Local test only",
    starts_at: `${dateIn(7)}T18:30`,
    ends_at: "",
    price: "",
  };
  const updated = {
    title: `Updated CMS event ${tag}`,
    blurb: "Revised local event description",
    starts_at: `${dateIn(8)}T19:15`,
    ends_at: `${dateIn(8)}T20:45`,
    price: "12.50",
  };
  const past = { ...updated, starts_at: `${dateIn(-7)}T19:15`, ends_at: `${dateIn(-7)}T20:45` };

  async function fillEvent(form, event) {
    await form.getByLabel("Title").fill(event.title);
    await form.getByLabel("Description").fill(event.blurb);
    await form.getByLabel("Date").fill(event.starts_at.slice(0, 10));
    await form.getByLabel("Start").fill(event.starts_at.slice(11));
    await form.getByLabel("End, optional").fill(event.ends_at.slice(11));
    await form.getByLabel("Price, optional").fill(event.price);
  }

  async function checkListing(section, event) {
    const article = section.locator("article.event");
    if (!event) {
      await section.locator(".events-empty").waitFor();
      assert.equal(await article.count(), 0);
      assert.equal(await section.getByText(tag).count(), 0);
      return;
    }
    await article.getByRole("heading", { name: event.title, exact: true }).waitFor();
    await article.getByText(event.blurb, { exact: true }).waitFor();
    assert.equal(await article.locator(".event-date time").getAttribute("datetime"), event.starts_at);
    for (const timestamp of [event.starts_at, event.ends_at].filter(Boolean)) {
      await article.locator(`time[datetime="${timestamp.slice(11)}"]`).waitFor();
    }
    if (event.price) assert.equal(await article.locator(".price").innerText(), `$${event.price}`);
  }

  async function checkViews({ preview, upcoming, earlier }) {
    await admin.goto("/admin/preview");
    await admin.getByRole("heading", { name: "Upcoming events" }).waitFor();
    await checkListing(admin.locator("main"), preview);

    for (const viewport of [phone, desktop]) {
      await guest.setViewportSize(viewport);
      await guest.goto("/events");
      const events = guest.locator("main");
      await events.getByRole("heading", { level: 1, name: "Events" }).waitFor();
      assert.equal(await events.locator("article.event").count(), [upcoming, earlier].filter(Boolean).length);
      for (const [name, expected] of [["Upcoming", upcoming], ["Earlier", earlier]]) {
        const region = events.getByRole("region", { name, exact: true });
        if (expected) await checkListing(region, expected);
        else assert.equal(await region.count(), 0, `Unexpected ${name} section`);
      }
      if (!upcoming && !earlier) await checkListing(events, null);
      if (earlier) await events.locator(".events-empty").waitFor();

      await guest.goto("/");
      await checkListing(guest.locator(".home-events"), upcoming);
    }
    await admin.goto("/admin/events");
  }

  // This database starts with no events. Follow the same row even when its title changes.
  const rows = db.prepare("SELECT id, title, blurb, starts_at, ends_at, price, status FROM events");
  const eventCard = id => admin.locator(`article:has(#title-${id})`);
  await admin.goto("/admin/events");
  assert.deepEqual((await rows.all()).results, []);
  const form = admin.locator('form:has(input[value="event-add"])');
  await fillEvent(form, initial);
  try {
    await save(form, "Save draft", "/admin/events?saved=draft");
    const savedDraft = await rows.first();
    assert.ok(savedDraft, "Save draft should create an event in isolated D1");
    const { id } = savedDraft;
    const card = eventCard(id);

    async function checkSaved(event, status) {
      assert.deepEqual((await rows.all()).results, [{ id, ...event, status }]);
      assert.equal(await card.locator(".badge").textContent(), status);
      assert.equal(await card.getByLabel("Title").inputValue(), event.title);
    }

    await checkSaved(initial, "draft");
    await checkViews({ preview: initial });
    t.diagnostic("Draft visible in preview and hidden from guests");

    await save(card, "Publish", "/admin/events?saved=published");
    await checkSaved(initial, "published");
    await checkViews({ preview: initial, upcoming: initial });
    t.diagnostic("Published event appeared on Events and Home");

    await fillEvent(card, updated);
    await save(card, "Publish", "/admin/events?saved=published");
    await checkSaved(updated, "published");
    await checkViews({ preview: updated, upcoming: updated });
    t.diagnostic("Updated title, description, date, times and price replaced the original event");

    await save(card, "Archive", "/admin/events?saved=archived");
    await checkSaved(updated, "archived");
    await checkViews({});
    t.diagnostic("Archive retained the edited row only in admin");

    await save(card, "Restore draft", "/admin/events?saved=draft");
    await checkSaved(updated, "draft");
    await checkViews({ preview: updated });
    t.diagnostic("Restored draft returned to preview and stayed off both guest pages");

    await save(card, "Publish", "/admin/events?saved=published");
    await checkSaved(updated, "published");
    await checkViews({ preview: updated, upcoming: updated });
    t.diagnostic("Republished event returned to Upcoming and Home with edits intact");

    await card.getByLabel("Date").fill(past.starts_at.slice(0, 10));
    await save(card, "Publish", "/admin/events?saved=published");
    await checkSaved(past, "published");
    await checkViews({ earlier: past });
    t.diagnostic("Past published event appeared only under Earlier, outside Upcoming, Home and preview");
  } finally {
    // Also handle a redirect failure after an insert or a regression that created duplicates.
    await admin.goto("/admin/events");
    for (const { id, title } of (await rows.all()).results) {
      if (!title.endsWith(tag)) continue;
      const card = eventCard(id);
      await card.getByLabel("Delete this event").check();
      await save(card, "Delete event", "/admin/events?saved=deleted");
      assert.equal(await card.count(), 0);
    }
    assert.deepEqual((await rows.all()).results, []);
    await checkViews({});
    t.diagnostic("Verified cleanup in D1, admin, preview and both guest views");
  }

  await admin.getByRole("button", { name: "Log out" }).click();
  await admin.waitForURL("/admin/login");
});
