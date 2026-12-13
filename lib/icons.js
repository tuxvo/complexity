// Inline SVG icons (24x24 grid). Everything is drawn here so the extension needs no image files for UI.
const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const P = {
  back: `<path d="M15 5l-7 7 7 7" ${S}/>`,
  dots: `<g fill="currentColor"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></g>`,
  external: `<g ${S}><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></g>`,
  chevron: `<path d="M9 5l7 7-7 7" ${S}/>`,
  home: `<path d="M12 3.3 3.2 10.4a1 1 0 0 0-.4.8V20a1 1 0 0 0 1 1H9v-5.6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V21h5.2a1 1 0 0 0 1-1v-8.8a1 1 0 0 0-.4-.8z" fill="currentColor"/>`,
  homeOutline: `<path d="M4 10.6 12 4.2l8 6.4V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z" ${S}/>`,
  search: `<g ${S}><circle cx="11" cy="11" r="6.6"/><path d="M16 16l4.6 4.6"/></g>`,
  shield: `<path d="M12 3l7.6 2.8v5.5c0 4.5-3.1 8.2-7.6 9.7-4.5-1.5-7.6-5.2-7.6-9.7V5.8z" ${S}/>`,
  user: `<g ${S}><circle cx="12" cy="8" r="3.8"/><path d="M4.6 20.5c.6-3.9 3.6-6 7.4-6s6.8 2.1 7.4 6"/></g>`,
  check: `<path d="M5.2 12.6l4.4 4.4L19 7.6" ${S} stroke-width="2.6"/>`,
  question: `<g ${S}><path d="M9.2 9.3a2.9 2.9 0 1 1 4.5 2.4c-1 .7-1.7 1.3-1.7 2.4"/></g><circle cx="12" cy="18" r="1.25" fill="currentColor"/>`,
  exclaim: `<path d="M12 5.5v8" ${S} stroke-width="2.8"/><circle cx="12" cy="18.2" r="1.5" fill="currentColor"/>`,
  info: `<path d="M12 10.5v6.5" ${S} stroke-width="2.6"/><circle cx="12" cy="6.8" r="1.4" fill="currentColor"/>`,
  calendar: `<g ${S}><rect x="3.8" y="5.2" width="16.4" height="15" rx="2.6"/><path d="M3.8 10h16.4M8.4 3.2v4M15.6 3.2v4"/></g>`,
  image: `<g ${S}><rect x="3.5" y="4.5" width="17" height="15" rx="2.6"/><circle cx="9" cy="10" r="1.5"/><path d="M4 17.5l5-4.8 3.6 3.4 2.6-2.4 5 4"/></g>`,
  doc: `<g ${S}><rect x="4.8" y="3.4" width="14.4" height="17.2" rx="2.6"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/></g>`,
  cloud: `<path d="M7.4 19a4.6 4.6 0 0 1-.7-9.15A6 6 0 0 1 18.2 10.7 4.2 4.2 0 0 1 17.6 19z" ${S}/>`,
  x: `<path d="M7 7l10 10M17 7L7 17" ${S} stroke-width="2.6"/>`,
  minus: `<path d="M6 12h12" ${S} stroke-width="2.4"/>`,
  plus: `<path d="M12 6v12M6 12h12" ${S} stroke-width="2.4"/>`,
  person: `<g fill="currentColor"><circle cx="12" cy="8.6" r="3.5"/><path d="M5.2 19.8c.3-3.4 2.9-5.3 6.8-5.3s6.5 1.9 6.8 5.3z"/></g>`,
  list: `<g ${S}><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".8"/><circle cx="4" cy="12" r=".8"/><circle cx="4" cy="18" r=".8"/></g>`,
  gauge: `<g ${S}><path d="M4.5 16a8 8 0 1 1 15 0"/><path d="M12 14l4-4"/></g>`,
  scale: `<g ${S}><path d="M12 4v16M7 20h10M5 8h14"/><path d="M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/></g>`,
  settings: `<g ${S}><path d="M5 7h9M18 7h1M5 17h1M10 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></g>`,
  newspaper: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
      <path d="M17.5 5.5h2.4a1.1 1.1 0 0 1 1.1 1.1V18a2.2 2.2 0 0 1-2.2 2.2H5.3A2.3 2.3 0 0 1 3 17.9V5.4a1.2 1.2 0 0 1 1.2-1.2h12.1a1.2 1.2 0 0 1 1.2 1.2z" transform="translate(0 -.2)"/>
      <rect x="5.6" y="7" width="5" height="4.4" rx=".6" fill="currentColor" opacity=".25"/><path d="M13 7.4h2.6M13 10h2.6M5.6 14h10M5.6 17h10"/></g>`,
};

export function icon(name, size = 24, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}

// Round verdict icon, as on the banner, the Set verdict list and the Explore list.
export function verdictIcon(key, size = 44) {
  const g = { 'false': 'exclaim', 'misleading': 'person', 'unverified': 'question', 'mostly-true': 'check' }[key] || 'question';
  return `<span class="vi vi-${key}" style="--s:${size}px">${icon(g, Math.round(size * 0.56))}</span>`;
}
