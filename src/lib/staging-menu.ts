import "server-only";
import { listMenu } from "./content";
import { formatPrice } from "./format";
import { LUNCH_FOOTNOTE } from "./lunch-menu";

function text(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function renderPublishedStagingMenu(): Promise<string | undefined> {
  try {
    const sections = await listMenu("public");
    if (!sections.length) return;
    const entries = sections.map((section) => {
      const items = section.items.map((item) => {
        const price = formatPrice(item.price);
        const name = item.name.toLowerCase();
        const photo = name.includes("vinny's burger") ? "burger"
          : name.includes("wings") ? "wings"
          : name.includes("brussels sprouts") ? "sprouts"
          : name.includes("kale salad") ? "kale-salad" : "";
        return `<article class="staging-menu-item">
  ${photo ? `<img class="staging-menu-photo" src="/staging-design/owner-photos/${photo}.webp" loading="lazy" alt="">` : ""}
  <div class="staging-menu-item-heading"><h4>${text(item.name)}${item.marked ? " *" : ""}</h4>${price ? `<span>${text(price)}</span>` : ""}</div>
  ${item.description ? `<p>${text(item.description)}</p>` : ""}
  ${item.gluten_free ? '<p class="staging-menu-dietary">Gluten free</p>' : ""}
</article>`;
      }).join("\n");

      return `<section class="staging-menu-section">
  <h3>${text(section.name)}</h3>
  ${section.blurb ? `<p>${text(section.blurb)}</p>` : ""}
  <div class="staging-menu-items">${items}</div>
</section>`;
    }).join("\n");
    const marks = sections.some((section) => section.items.some((item) => item.marked));
    return entries + (marks ? `<p class="staging-menu-footnote">${text(LUNCH_FOOTNOTE)}</p>` : "");
  } catch {
    return;
  }
}
