{
  const menus = [...document.querySelectorAll(".service-menus > details[id]")];

  function openLinkedMenu() {
    const menu = menus.find(({ id }) => `#${id}` === location.hash);
    if (!menu) return;

    menu.open = true;
    menu.scrollIntoView();
  }

  for (const menu of menus) {
    menu.querySelector("summary").addEventListener("click", () => {
      const hash = menu.open ? "#menu" : `#${menu.id}`;
      history.replaceState(history.state, "", hash);
    });
  }

  window.addEventListener("hashchange", openLinkedMenu);
  openLinkedMenu();

  window.addEventListener("load", async () => {
    await document.fonts.ready;
    // Give the header's resize observer a frame to update the scroll offset.
    requestAnimationFrame(() => requestAnimationFrame(openLinkedMenu));
  }, { once: true });
}
