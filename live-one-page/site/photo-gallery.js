const photoDialog = document.querySelector(".photo-dialog");
const gallery = document.querySelector(".photo-gallery");

if (gallery) {
  const track = gallery.querySelector(".photo-pages");
  const pages = [...track.querySelectorAll(".photo-grid")];
  const previous = gallery.querySelector(".gallery-previous");
  const next = gallery.querySelector(".gallery-next");
  const status = document.querySelector(".gallery-page-status");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let activePage = -1;

  function updateActivePage() {
    const pageIndex = Math.round(track.scrollLeft / track.clientWidth);
    if (!pages[pageIndex] || pageIndex === activePage) return;

    activePage = pageIndex;
    for (const [index, page] of pages.entries()) {
      const inactive = index !== activePage;
      if (inactive && page.contains(document.activeElement)) track.focus({ preventScroll: true });
      page.inert = inactive;
    }
    previous.setAttribute("aria-disabled", String(activePage === 0));
    next.setAttribute("aria-disabled", String(activePage === pages.length - 1));
    status.textContent = `Gallery page ${activePage + 1} of ${pages.length}`;
  }

  function changePage(offset) {
    const destination = activePage + offset;
    if (!pages[destination]) return;

    track.scrollTo({
      left: track.clientWidth * destination,
      behavior: reducedMotion.matches ? "instant" : "smooth",
    });
  }

  gallery.setAttribute("data-paginated", "");
  track.tabIndex = 0;
  previous.hidden = false;
  next.hidden = false;
  status.hidden = false;
  previous.addEventListener("click", () => changePage(-1));
  next.addEventListener("click", () => changePage(1));
  track.addEventListener("scroll", updateActivePage, { passive: true });
  track.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

    event.preventDefault();
    changePage(event.key === "ArrowLeft" ? -1 : 1);
  });
  updateActivePage();
}

if (typeof photoDialog?.showModal === "function") {
  const preview = photoDialog.querySelector("img");
  let opener;

  for (const link of document.querySelectorAll(".photo-grid a")) {
    const thumbnail = link.querySelector("img");

    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !thumbnail.naturalWidth) return;

      preview.src = thumbnail.currentSrc;
      preview.alt = thumbnail.alt;
      try {
        photoDialog.showModal();
      } catch {
        // The original image link still works when the dialog cannot open.
        return;
      }

      event.preventDefault();
      opener = link;
    });
  }

  photoDialog.addEventListener("click", (event) => {
    if (event.target === photoDialog) photoDialog.close();
  });
  photoDialog.addEventListener("close", () => opener?.focus());
}
