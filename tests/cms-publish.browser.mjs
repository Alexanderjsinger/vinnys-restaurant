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
  const { compatibilityDate, compatibilityFlags, assets, env } = JSON.parse(
    readFileSync(path.join(root, "worker.config.json"), "utf8"),
  );
  assert.equal(env.DB.id, "5bd8ee69-a229-4156-a6fa-166f55e3abcb");
  assert.deepEqual(env.MEDIA, { type: "r2", name: "vinnys-bar-grill-media" });
  assert.deepEqual(env.VINNYS_STAGING_DEMO_EVENTS, { type: "text", value: "0" });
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
          MEDIA: { type: "r2", name: "local-cms-test" },
          VINNYS_STAGING_DEMO_EVENTS: env.VINNYS_STAGING_DEMO_EVENTS,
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
  const photoUrl = "https://images.example.test/event.webp";
  const ticketUrl = "https://example.com/e6-tickets";
  const phoneNumber = "(734) 905-7051";

  // dispatchFetch supplies the host to the local Worker without contacting staging.
  async function stagingHtml(route) {
    const response = await worker.dispatchFetch("https://vinnys-bar-grill.toastisadog.workers.dev" + route);
    assert.equal(response.status, 200, route);
    return response.text();
  }

  async function newPage() {
    const page = await browser.newPage({ baseURL: origin });
    page.setDefaultTimeout(10000);
    await page.route("**/*", route => {
      const url = route.request().url();
      // Exercise a direct HTTPS photo without making an external request.
      if (url === photoUrl) return route.fulfill({ path: "public/events/demo-trivia.webp" });
      return new URL(url).origin === origin ? route.continue() : route.abort();
    });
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
    const stagingMenu = await stagingHtml("/menu");
    const burgerPrices = [...stagingMenu.matchAll(/<h4>VINNY'S BURGER(?: \*)?<\/h4><span>([^<]+)<\/span>/g)];
    assert.deepEqual(burgerPrices.map(match => match[1]), [expected, expected], "both staging menu layouts");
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
    photo: "",
    next_step: "",
  };
  const published = { ...initial, photo: photoUrl };
  const updated = {
    ...published,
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

  async function checkPhoto(container, event) {
    const image = container.locator("img");
    if (!event.photo) {
      assert.equal(await image.count(), 0);
      return;
    }
    await image.waitFor();
    assert.equal(await image.getAttribute("src"), event.photo);
    assert.equal(await image.getAttribute("alt"), event.title);
    await image.evaluate(img => img.decode());
  }

  async function checkNextStep(article, value) {
    const link = article.locator("a");
    assert.equal(await link.count(), value ? 1 : 0);
    const text = await article.innerText();
    for (const label of [ticketUrl, phoneNumber, "Call us"]) {
      if (label !== value) assert.ok(!text.includes(label), `Unexpected event text: ${label}`);
    }
    if (!value) return;
    await link.waitFor();
    assert.equal(await link.innerText(), value);
    const isPhone = value === phoneNumber;
    assert.equal(await link.getAttribute("href"), isPhone ? "tel:+17349057051" : value);
    assert.equal(await link.getAttribute("data-track"), isPhone ? "phone_click" : null);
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
    const date = article.locator(".event-date time");
    assert.equal(await date.getAttribute("datetime"), event.starts_at);
    const day = new Date(event.starts_at.slice(0, 10));
    assert.equal(await date.innerText(), day.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" }));
    const times = [event.starts_at, event.ends_at].filter(Boolean).map(value => value.slice(11));
    const clock = article.locator("p:not(.event-date):has(time)");
    assert.deepEqual(await clock.locator("time").evaluateAll(nodes => nodes.map(node => node.dateTime)), times);
    const labels = { "18:30": "6:30 p.m.", "19:15": "7:15 p.m.", "20:45": "8:45 p.m." };
    assert.equal(await clock.innerText(), times.map(time => labels[time]).join(" – ") + " ET");
    assert.deepEqual(await article.locator(".price").allInnerTexts(), event.price ? [`$${event.price}`] : []);
    await checkPhoto(article, event);
    await checkNextStep(article, event.next_step);
  }

  async function checkViews({ preview, upcoming, earlier }) {
    const home = await stagingHtml("/");
    if (upcoming) {
      assert.equal(home.split(`<h3>${upcoming.title}</h3>`).length - 1, 2, "both staging homepage layouts");
      assert.ok(home.includes(`datetime="${upcoming.starts_at}"`));
      if (upcoming.price) assert.ok(home.includes(`<strong>$${upcoming.price}</strong>`));
      if (upcoming.photo) assert.ok(home.includes(`src="${upcoming.photo}"`));
    } else {
      assert.ok(!home.includes(tag), "draft, archived, deleted and past events are hidden on staging home");
      assert.ok(!home.includes('class="staging-events"'), "no empty section");
    }
    const stagingEvents = await stagingHtml("/events");
    assert.doesNotMatch(stagingEvents, /Concept preview/);
    const visible = upcoming ?? earlier;
    if (visible) assert.ok(stagingEvents.includes(visible.title), "published event on staging /events");
    else assert.ok(!stagingEvents.includes(tag), "unpublished event hidden on staging /events");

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
  const rows = db.prepare("SELECT id, title, blurb, starts_at, ends_at, price, photo, next_step, status FROM events");
  const eventCard = id => admin.locator(`article:has(#title-${id})`);
  await admin.goto("/admin/events");
  assert.deepEqual((await rows.all()).results, []);
  const form = admin.locator('form:has(input[value="event-add"])');
  await fillEvent(form, initial);
  try {
    const records = db.prepare("SELECT * FROM events");
    async function rejectEdit(target, button, code, message) {
      const before = await records.all();
      // A rejected edit must also leave other submitted fields and timestamps untouched.
      await target.getByLabel("Description").fill("This edit must not persist");
      await target.getByRole("button", { name: button, exact: true }).click();
      await admin.waitForURL(`/admin/events?error=${code}`);
      assert.match(await admin.getByRole("alert").innerText(), message);
      assert.equal(await admin.locator(".banner-good").count(), 0);
      assert.deepEqual((await records.all()).results, before.results);
    }

    const orderMessage = /end time later than the start time on the same day, or leave it blank/;
    await form.getByLabel("End, optional").fill("18:00");
    await rejectEdit(form, "Save draft", "event-end-order", orderMessage);
    t.diagnostic("Rejected an early end on a new draft without inserting an event");

    await fillEvent(form, initial);
    await save(form, "Save draft", "/admin/events?saved=draft");
    const savedDraft = await rows.first();
    assert.ok(savedDraft, "Save draft should create an event in isolated D1");
    const { id } = savedDraft;
    const card = eventCard(id);
    const photo = card.getByLabel("Photo URL, optional");
    const nextStep = card.getByLabel("Next step, optional");

    async function checkSaved(event, status) {
      assert.deepEqual((await rows.all()).results, [{ id, ...event, status }]);
      assert.equal(await card.locator(".badge").textContent(), status);
      assert.equal(await card.getByLabel("Title").inputValue(), event.title);
      assert.equal(await card.getByLabel("Description").inputValue(), event.blurb);
      assert.equal(await card.getByLabel("Date").inputValue(), event.starts_at.slice(0, 10));
      assert.equal(await card.getByLabel("Start").inputValue(), event.starts_at.slice(11));
      assert.equal(await card.getByLabel("End, optional").inputValue(), event.ends_at.slice(11));
      assert.equal(await card.getByLabel("Price, optional").inputValue(), event.price);
      assert.equal(await photo.inputValue(), event.photo);
      assert.equal(await nextStep.inputValue(), event.next_step);
      await checkPhoto(card, event);
    }

    async function checkPublished(event) {
      await checkSaved(event, "published");
      await checkViews({ preview: event, upcoming: event });
    }

    await checkSaved(initial, "draft");
    await checkViews({ preview: initial });
    t.diagnostic("Draft visible in preview and hidden from guests");

    await photo.fill("/media/1");
    await rejectEdit(card, "Save draft", "photo", /That photo did not save/);
    await checkSaved(initial, "draft");
    await checkViews({ preview: initial });
    t.diagnostic("Rejected /media/1 with the photo error and preserved the draft");

    await photo.fill(photoUrl);
    await save(card, "Publish", "/admin/events?saved=published");
    await checkPublished(published);
    t.diagnostic("Direct HTTPS photo decoded in admin, preview, Events and Home");

    await photo.fill("https://images.example.test/poster/view");
    await rejectEdit(card, "Publish", "photo", /That photo did not save/);
    await checkPublished(published);
    t.diagnostic("Rejected a viewer URL and retained the published photo");

    await fillEvent(card, { ...updated, price: "$12.50" });
    await save(card, "Publish", "/admin/events?saved=published");
    await checkPublished(updated);
    t.diagnostic("Updated title, description, date, times and price replaced the original event");

    // Native required controls stop the submission and leave the unsaved form in place.
    for (const label of ["Date", "Start"]) {
      const before = await records.all();
      const field = card.getByLabel(label);
      await field.fill("");
      await card.getByRole("button", { name: "Publish" }).click();
      assert.ok(await field.evaluate(input => input.validity.valueMissing && input.matches(":focus")));
      assert.deepEqual((await records.all()).results, before.results);
      await admin.reload();
      await checkPublished(updated);
      t.diagnostic(`Chromium blocked a blank ${label} and the published event stayed unchanged`);
    }

    // Native date/time inputs cannot hold these strings. Change one field as the
    // browser serializes the real Publish form to exercise server validation too.
    for (const [name, value, code, message] of [
      ["event_date", "2099-02-29", "event-date", /Event not saved\. Choose a valid calendar date\./],
      ["start_time", "25:00", "event-start", /Event not saved\. Enter a valid start time\./],
      ["end_time", "20:60", "event-end", /Event not saved\. Enter a valid end time or leave it blank\./],
    ]) {
      await card.locator(`input[name="${name}"]`).evaluate((input, value) => {
        input.form.addEventListener("formdata", event => event.formData.set(input.name, value), { once: true });
      }, value);
      await rejectEdit(card, "Publish", code, message);
      await checkPublished(updated);
      t.diagnostic(`Rejected ${name}=${value} with ${code} and preserved the published event`);
    }

    for (const end of ["19:15", "19:14"]) {
      await card.getByLabel("End, optional").fill(end);
      await rejectEdit(card, "Publish", "event-end-order", orderMessage);
      await checkPublished(updated);
      t.diagnostic(`Rejected end ${end} for a 19:15 start and preserved the published event`);
    }

    for (const amount of ["free", "-1", "12.345"]) {
      await card.getByLabel("Price, optional").fill(amount);
      await rejectEdit(card, "Publish", "price", /Price must be a number like 12 or 12\.50/);
      await checkPublished(updated);
      t.diagnostic(`Rejected price ${amount} and retained $12.50`);
    }

    await save(card, "Archive", "/admin/events?saved=archived");
    await checkSaved(updated, "archived");
    await checkViews({});
    t.diagnostic("Archive retained the edited row only in admin");

    await save(card, "Restore draft", "/admin/events?saved=draft");
    await checkSaved(updated, "draft");
    await checkViews({ preview: updated });
    t.diagnostic("Restored draft returned to preview and stayed off both guest pages");

    await save(card, "Publish", "/admin/events?saved=published");
    await checkPublished(updated);
    t.diagnostic("Republished event returned to Upcoming and Home with edits intact");

    async function publishNextStep(value) {
      await nextStep.fill(value);
      await save(card, "Publish", "/admin/events?saved=published");
      await checkPublished({ ...updated, next_step: value });
    }

    await publishNextStep(ticketUrl);
    await publishNextStep(phoneNumber);
    t.diagnostic("Verified HTTPS and phone labels, destinations and phone-only tracking");

    await nextStep.fill("ftp://example.com/tickets");
    await rejectEdit(card, "Publish", "nextstep", /That next step did not save/);
    await checkPublished({ ...updated, next_step: phoneNumber });
    t.diagnostic("Rejected an unsupported URL and retained the published phone link");

    await publishNextStep("");
    t.diagnostic("Clearing the next step removed its link and label");

    await nextStep.fill("Call us");
    await rejectEdit(card, "Publish", "nextstep", /That next step did not save/);
    await checkPublished(updated);
    t.diagnostic("Rejected free text without changing the blank next step");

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

test("staging home shows the first three public events once per layout", async t => {
  const worker = localWorker(randomUUID());
  t.after(() => worker.dispose());
  const { origin } = await worker.ready;
  const staging = (path) => worker.dispatchFetch("https://vinnys-bar-grill.toastisadog.workers.dev" + path);
  const empty = await staging("/");
  assert.equal(empty.status, 200);
  assert.doesNotMatch(await empty.text(), /class="staging-events"/);

  const db = await worker.getD1Database("DB");
  const add = db.prepare(
    "INSERT INTO events (title, starts_at, status, is_sample, blurb, next_step) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const first = 'A & B <test> "$&"';
  const names = [first, "Second", "Third"];
  for (const [title, start, status = "published", sample = 0] of [
    ["Past", "2000-01-01T12:00"],
    ["Unpublished", "2099-01-01T12:00", "draft"],
    ["Archived", "2099-01-01T12:00", "archived"],
    ["Sample", "2099-01-01T12:00", "published", 1],
    ["Fourth", "2099-02-05T12:00"],
    ["Third", "2099-02-04T12:00"],
    ["Second", "2099-02-03T12:00"],
    [first, "2099-02-02T12:00"],
  ]) {
    await add.bind(title, start, status, sample, "<em>Local only</em>", "javascript:alert(1)").run();
  }

  const response = await staging("/");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(response.headers.get("etag"), null);
  const html = await response.text();

  // Replay the staging-host HTML with local assets only.
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    const asset = await staging(url.pathname);
    return route.fulfill({
      status: asset.status,
      contentType: asset.headers.get("content-type") ?? "application/octet-stream",
      body: Buffer.from(await asset.arrayBuffer()),
    });
  });
  await page.goto(origin);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const section = page.getByRole("region", { name: "Upcoming events" });
    assert.equal(await section.count(), 1);
    assert.deepEqual(await section.locator("h3").allTextContents(), names);
    assert.equal(await section.locator("em, test").count(), 0);
    assert.equal(await section.locator("a").count(), 1);
    assert.equal(await section.getByRole("link", { name: "All events" }).getAttribute("href"), "/events");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});
