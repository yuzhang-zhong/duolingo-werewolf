(() => {
  const paths = {
    home:'<path d="m3 10 9-7.5 9 7.5v10a1 1 0 0 1-1 1h-5.5v-7h-5v7H4a1 1 0 0 1-1-1z"/>',
    layers:'<rect x="6" y="5" width="14" height="16" rx="3"/><path d="M3 16V5a3 3 0 0 1 3-3h10M10 10h6m-6 4h4"/>',
    cards:'<rect x="5" y="4" width="14" height="17" rx="3"/><path d="m12 8 1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5z"/>',
    book:'<path d="M3 4.5q4.5-2 9 1 4.5-3 9-1v14q-5-2-9 1-4-3-9-1zM12 5.5v14"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',right:'<path d="m9 5 7 7-7 7"/>',
    diagonal:'<path d="M6 18 18 6M7 6h11v11"/>',back:'<path d="m15 5-7 7 7 7"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/>',
    time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',moon:'<path d="M20.5 15.5A9 9 0 0 1 8.5 3.5a9 9 0 1 0 12 12z"/>',
    key:'<circle cx="8" cy="14" r="4"/><path d="m11 11 8-8 3 3-2 2-2-2-2 2 2 2-2 2"/>',
    enter:'<path d="M13 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-6M3 12h12m-5-5 5 5-5 5"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    shuffle:'<path d="M3 6h3c4 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 4-3 5-5m3-5c2-2 3-2 7-2m-3-3 3 3-3 3"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5V3H4v13h2"/>',
    plus:'<path d="M12 5v14M5 12h14"/>', check:'<path d="m4 12 5 5L20 6"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>',
    reset:'<path d="M3 5v5h5M4 9a8 8 0 1 1 0 7"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  };
  window.wolfIcon = (name,size=22) => '<svg aria-hidden="true" focusable="false" width="'+Number(size)+'" height="'+Number(size)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] || paths.cards)+'</svg>';
  document.querySelectorAll('[data-icon]').forEach(el => el.replaceWith(document.createRange().createContextualFragment(window.wolfIcon(el.dataset.icon))));
})();
