import "server-only";
import { listEvents } from "./content";
import { splitPublicEvents } from "./events-public";
import { cleanEventPhoto, detroitNowLocal, eventNextStepHref, formatLongDate, formatPrice, formatTime } from "./format";
import type { EventRow } from "./types";

// The recovered templates are plain HTML. Escape both text and quoted attribute values.
function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function eventListing(event: EventRow): string {
  const photo = cleanEventPhoto(event.photo);
  const href = eventNextStepHref(event.next_step);
  const start = event.starts_at.slice(11, 16);
  const end = event.ends_at.slice(11, 16);
  const hours = [start, end].filter(Boolean).map(formatTime).join(" – ");
  const price = formatPrice(event.price);
  const title = escapeHtml(event.title);
  return `<article class="staging-event">
    <div class="staging-event-when">
      <time datetime="${escapeHtml(event.starts_at)}">${escapeHtml(formatLongDate(event.starts_at))}</time>
      ${hours ? `<p>${escapeHtml(hours)} ET</p>` : ""}
    </div>
    <div class="staging-event-info">
      <h3>${title}</h3>
      ${event.blurb ? `<p>${escapeHtml(event.blurb)}</p>` : ""}
      ${price ? `<strong>${escapeHtml(price)}</strong>` : ""}
      ${href ? `<a href="${escapeHtml(href)}">${escapeHtml(event.next_step)}</a>` : ""}
    </div>
    ${photo ? `<img src="${escapeHtml(photo)}" alt="${title}" loading="lazy" referrerpolicy="no-referrer">` : ""}
  </article>`;
}

export async function renderPublishedStagingEvents(): Promise<string> {
  try {
    // The public store excludes drafts, archives and samples and orders by start time, then ID.
    const { upcoming } = splitPublicEvents(await listEvents("public"), detroitNowLocal());
    if (!upcoming.length) return "";
    return `<section class="staging-events" aria-label="Upcoming events">
      <div class="staging-events-heading">
        <h2>Upcoming events</h2>
        <a href="/events">All events <span aria-hidden="true">→</span></a>
      </div>
      ${upcoming.slice(0, 3).map(eventListing).join("\n")}
    </section>`;
  } catch {
    // Keep the original homepage usable if the public event store is unavailable.
    return "";
  }
}
