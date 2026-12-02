const bar = document.querySelector(".utility");
const header = bar.closest(".site-header");
const viewport = bar.querySelector(".utility-viewport");
const track = bar.querySelector(".utility-track");
const messages = track.firstElementChild;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const pixelsPerSecond = 16;

const duplicate = messages.cloneNode(true);
duplicate.setAttribute("aria-hidden", "true");
track.append(duplicate);

let animation;
let duration = 0;

function updatePlayback() {
  if (!animation) return;
  if (document.hidden) animation.pause();
  else animation.play();
}

function layout() {
  const progress = animation ? (Number(animation.currentTime) % duration) / duration : 0;
  animation?.cancel();
  animation = undefined;

  const scrolling = !reducedMotion.matches;
  bar.toggleAttribute("data-scrolling", scrolling);
  duplicate.hidden = !scrolling;
  for (const group of [messages, duplicate]) {
    group.style.minWidth = scrolling ? `${viewport.clientWidth}px` : "";
  }
  if (!scrolling) return;

  const distance = messages.getBoundingClientRect().width;
  if (!distance) return;
  duration = distance / pixelsPerSecond * 1000;
  animation = track.animate(
    [{ transform: "translateX(0)" }, { transform: `translateX(-${distance}px)` }],
    { duration, iterations: Infinity, easing: "linear" },
  );
  animation.currentTime = progress * duration;
  updatePlayback();
}

reducedMotion.addEventListener("change", layout);
document.addEventListener("visibilitychange", updatePlayback);
document.addEventListener("site-content-updated", layout);
layout();
new ResizeObserver(layout).observe(viewport);
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--header-height", `${header.offsetHeight + 8}px`);
}).observe(header);
document.fonts.ready.then(layout);
