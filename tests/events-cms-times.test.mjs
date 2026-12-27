import assert from "node:assert/strict";
import { test } from "node:test";
import "./register.mjs";

// Load the save handler with the same local Worker stubs as the store tests.
const { applyAdminSave } = await import("../src/lib/mutate.ts");
const { adminError } = await import("../src/lib/messages.ts");
const { writesRecorded } = await import("cloudflare:workers");

const valid = { event_date: "2099-03-01", start_time: "19:15", end_time: "20:45" };

for (const intent of ["event-add", "event-update"]) {
  test(`${intent} identifies the invalid event field before any write`, async () => {
    const cases = [
      [{ ...valid, event_date: "" }, "event-date"],
      [{ ...valid, event_date: "2099-02-29" }, "event-date"],
      [{ ...valid, start_time: "" }, "event-start"],
      [{ ...valid, start_time: "25:00" }, "event-start"],
      [{ ...valid, end_time: "20:60" }, "event-end"],
      [{ ...valid, end_time: "19:15" }, "event-end-order"],
      [{ ...valid, end_time: "19:14" }, "event-end-order"],
      [{ starts_at: "2099-02-29T19:15" }, "event-date"],
      [{ starts_at: "2099-03-01T25:00" }, "event-start"],
      [{ ...valid, title: "" }, "required"],
      [{ ...valid, blurb: "" }, "required"],
    ];
    for (const [fields, error] of cases) {
      const form = new FormData();
      form.set("intent", intent);
      if (intent === "event-update") form.set("id", "1");
      form.set("action", "publish");
      form.set("title", "Fixture event");
      form.set("blurb", "Local test only");
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      assert.equal(await applyAdminSave(form), `/admin/events?error=${error}`, JSON.stringify(fields));
    }
    assert.deepEqual(writesRecorded(), []);
  });
}

test("event alerts explain how to correct the schedule", () => {
  assert.match(adminError("event-date"), /valid calendar date/);
  assert.match(adminError("event-start"), /valid start time/);
  assert.match(adminError("event-end"), /valid end time or leave it blank/);
  assert.match(adminError("event-end-order"), /later than the start time on the same day, or leave it blank/);
});
