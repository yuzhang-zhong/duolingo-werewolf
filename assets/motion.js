(() => {
  "use strict";
  let playback = 0;
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  const replayIcon = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.3 8A6 6 0 1 1 5 14M4 4v4.5h4.5"/></svg>';
  const fresh = url => url + (url.endsWith(".webp") ? "#play=" : "?play=") + (++playback);

  function player(animated, still, label, className, width, height, autoplay=true, eventKey="") {
    const source = autoplay ? `<source media="(prefers-reduced-motion: no-preference)" srcset="${escape(fresh(animated))}">` : "";
    return `<button type="button" class="motion-player ${className}" data-replay-image="${escape(animated)}"${eventKey ? ` data-motion-event="${escape(eventKey)}"` : ""} aria-label="重播${escape(label)}" title="重播${escape(label)}">
      <picture>${source}<img src="${escape(still)}" width="${width}" height="${height}" alt="${escape(label)}"></picture><span class="motion-indicator" aria-hidden="true">${replayIcon}<span>重播</span></span>
    </button>`;
  }

  function role(name, className) {
    const filename = encodeURIComponent(name);
    return player(`assets/role-motion/${filename}.webp`, `assets/role-models/posters/${filename}.png`, name + "角色动作", className, 280, 260);
  }

  document.addEventListener("click", event => {
    const button = event.target.closest?.("button[data-replay-image]");
    if (!button) return;
    const picture = button.querySelector("picture");
    const source = document.createElement("source");
    source.srcset = fresh(button.dataset.replayImage);
    const previous = picture.querySelector("source");
    if (previous) previous.replaceWith(source);
    else picture.prepend(source);
    if(button.dataset.replayImage.endsWith(".webp")) {
      const img=picture.querySelector("img");
      img.src=img.getAttribute("src");
    }
  });

  // A newly opened picture can inherit the last frame of a cached WebP.
  // Reset the image request once for this play without fetching another copy.
  document.addEventListener("load", event => {
    const img=event.target;
    if(!img.matches?.(".motion-player img") || !img.currentSrc.includes(".webp#") || img.dataset.playing===img.currentSrc) return;
    img.dataset.playing=img.currentSrc;
    img.src=img.getAttribute("src");
  },true);

  // If the animation is unavailable, the same control still displays its original illustration.
  document.addEventListener("error", event => {
    if (event.target.matches?.(".motion-player picture img")) event.target.parentElement.querySelector("source")?.remove();
  }, true);
  window.WolfMotion = {player, role};
})();
