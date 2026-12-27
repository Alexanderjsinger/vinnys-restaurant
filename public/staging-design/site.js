for (const inquiry of document.querySelectorAll("#contact-inquiry-form, [data-mobile-inquiry]")) {
  inquiry.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(inquiry);
    const status = inquiry.querySelector(".form-status");
    const button = inquiry.querySelector('button[type="submit"]');
    const subject = inquiry.elements.subject;
    const selection = subject?.selectedOptions[0];
    const topic = !subject || ["private-party", "private-event", "catering"].includes(subject.value)
      ? "Special events"
      : "General question";
    const details = [
      selection && `Inquiry type: ${selection.textContent}`,
      fields.get("phone") && `Phone: ${fields.get("phone")}`,
      fields.get("party_size") && `Guest count and date: ${fields.get("party_size")}`,
      fields.get("message"),
    ].filter(Boolean).join("\n");
    button.disabled = true;
    status.textContent = "Sending…";
    try {
      const response = await fetch(inquiry.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams({
          kind: "message",
          name: fields.get("name") || `${fields.get("first_name")} ${fields.get("last_name")}`,
          email: fields.get("email"),
          topic,
          message: details,
        }),
      });
      const result = await response.json();
      status.textContent = Object.values(result.errors || {}).join(" ") || result.message;
      if (response.ok) inquiry.reset();
    } catch {
      status.textContent = "Your message couldn’t be sent. Please try again or call (734) 905-7051.";
    } finally {
      button.disabled = false;
    }
  });
}

const career = document.querySelector("#career-modal");
if (career) {
  const opener = document.querySelector("[data-career-open]");
  const close = () => {
    career.classList.add("hidden");
    opener.focus();
  };
  opener.addEventListener("click", () => {
    career.classList.remove("hidden");
    career.querySelector("input").focus();
  });
  career.querySelectorAll('button[type="button"]').forEach((button) => button.addEventListener("click", close));
  career.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  career.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const draft = [
      `Name: ${fields.get("name")}`,
      `Email: ${fields.get("email")}`,
      `Phone: ${fields.get("phone")}`,
      `Position: ${fields.get("position")}`,
      `Experience: ${fields.get("experience")}`,
      `Portfolio: ${fields.get("portfolio")}`,
    ].join("\n");
    window.location.href = `mailto:careers@vinnysbarandgrill.com?subject=Vinny%27s%20career%20application&body=${encodeURIComponent(draft)}`;
    career.querySelector("#career-modal-success").classList.remove("hidden");
  });
}

const gallery = document.querySelector("#image-lightbox");
if (gallery) {
  const close = gallery.querySelector("#lightbox-close");
  let activeCard;
  document.querySelectorAll(".gallery-item").forEach((card) => {
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-haspopup", "dialog");
    card.addEventListener("click", () => {
      activeCard = card;
      const preview = gallery.querySelector("#lightbox-img");
      preview.alt = card.querySelector("img").alt;
      close.focus();
    });
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.click();
      }
    });
  });
  close.addEventListener("click", () => activeCard?.focus());
  gallery.addEventListener("click", (event) => {
    if (event.target === gallery) activeCard?.focus();
  });
  gallery.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close.click();
    if (event.key === "Tab") event.preventDefault();
  });
}

const reviews = document.querySelector("#testimonial-track");
if (reviews) {
  document.querySelector("#testimonial-prev").addEventListener("click", () => reviews.prepend(reviews.lastElementChild));
  document.querySelector("#testimonial-next").addEventListener("click", () => reviews.append(reviews.firstElementChild));
}

const map = document.querySelector("#location-map-art");
if (map) {
  const zoomIn = document.querySelector('[data-map-zoom="in"]');
  const zoomOut = document.querySelector('[data-map-zoom="out"]');
  let level = 0;
  function renderZoom() {
    const scale = 1 + level * 0.25;
    map.style.transform = `scale(${scale})`;
    zoomIn.disabled = level === 3;
    zoomOut.disabled = level === 0;
  }
  zoomIn.addEventListener("click", () => {
    level += 1;
    renderZoom();
  });
  zoomOut.addEventListener("click", () => {
    level -= 1;
    renderZoom();
  });
  renderZoom();
}

const guestMenu = document.querySelector(".guest-menu");
if (guestMenu) {
  const trigger = guestMenu.querySelector("summary");
  const desktop = matchMedia("(min-width: 1024px)");
  guestMenu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !guestMenu.open) return;
    guestMenu.open = false;
    trigger.focus();
  });
  document.addEventListener("click", (event) => {
    if (guestMenu.open && !guestMenu.contains(event.target)) guestMenu.open = false;
  });
  desktop.addEventListener("change", () => { guestMenu.open = false; });
}

const announcements = document.querySelector(".guest-announcements");
if (announcements) {
  const viewport = announcements.querySelector(".guest-announcements-content");
  const track = announcements.querySelector(".guest-announcements-track");
  const group = track.firstElementChild;
  const messages = [...group.children];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const pixelsPerSecond = 16;
  const duplicate = group.cloneNode(true);
  duplicate.setAttribute("aria-hidden", "true");
  for (const message of duplicate.children) message.hidden = false;
  track.append(duplicate);

  let animation;
  let duration = 0;

  function syncPlayback() {
    if (!animation) return;
    if (document.hidden) animation.pause();
    else animation.play();
  }

  function layout() {
    const fraction = animation && duration ? (Number(animation.currentTime) % duration) / duration : 0;
    animation?.cancel();
    animation = undefined;
    const scrolling = !reducedMotion.matches;
    announcements.toggleAttribute("data-scrolling", scrolling);
    duplicate.hidden = !scrolling;
    if (!scrolling) {
      messages.forEach((message, index) => { message.hidden = index !== 0; });
      return;
    }

    messages.forEach((message) => { message.hidden = false; });
    for (const set of [group, duplicate]) set.style.minWidth = `${viewport.clientWidth}px`;
    const distance = group.getBoundingClientRect().width;
    if (!distance) return;
    duration = distance / pixelsPerSecond * 1000;
    animation = track.animate(
      [{ transform: "translateX(0)" }, { transform: `translateX(-${distance}px)` }],
      { duration, iterations: Infinity, easing: "linear" },
    );
    animation.currentTime = fraction * duration;
    syncPlayback();
  }

  reducedMotion.addEventListener("change", layout);
  document.addEventListener("visibilitychange", syncPlayback);
  layout();
  new ResizeObserver(layout).observe(viewport);
}

const phoneGallery = document.querySelector(".phone-photo-dialog");
if (phoneGallery) {
  let activePhoto;
  const phoneWidth = matchMedia("(max-width: 767px)");
  for (const card of document.querySelectorAll("[data-phone-gallery]")) {
    function showPhoto() {
      activePhoto = card;
      const image = card.querySelector("img");
      const preview = phoneGallery.querySelector("img");
      preview.src = image.src;
      preview.alt = image.alt;
      phoneGallery.querySelector("h2").textContent = card.querySelector("h2").textContent;
      phoneGallery.querySelector("p").textContent = card.querySelector("p").textContent;
      phoneGallery.showModal();
    }
    card.addEventListener("click", showPhoto);
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      showPhoto();
    });
  }
  phoneGallery.addEventListener("click", (event) => {
    if (event.target === phoneGallery) phoneGallery.close();
  });
  phoneGallery.addEventListener("close", () => {
    if (phoneWidth.matches) activePhoto?.focus();
  });
  phoneWidth.addEventListener("change", () => {
    if (!phoneWidth.matches && phoneGallery.open) phoneGallery.close();
  });
}

const phoneReview = document.querySelector("[data-phone-review]");
if (phoneReview && reviews) {
  const author = document.querySelector("[data-phone-review-author]");
  const cards = [...reviews.children].map((card) => ({
    quote: card.querySelector("p")?.textContent.trim(),
    author: card.lastElementChild?.textContent.trim(),
  })).filter((card) => card.quote && card.author);
  let current = 0;
  function showReview() {
    phoneReview.textContent = cards[current].quote;
    author.textContent = cards[current].author;
  }
  if (cards.length) {
    showReview();
    for (const button of document.querySelectorAll("[data-phone-review-step]")) {
      button.addEventListener("click", () => {
        const step = button.dataset.phoneReviewStep === "next" ? 1 : -1;
        current = (current + step + cards.length) % cards.length;
        showReview();
      });
    }
  }
}

for (const photo of document.querySelectorAll(".staging-event img")) {
  photo.addEventListener("error", () => photo.remove(), { once: true });
  if (photo.complete && !photo.naturalWidth) photo.remove();
}
