// Chart Desk UI — vanilla JS, no build step. Talks to the local API.
import { colorOf, folderOf, foldersOf, leafOf, normTag, orderBetween, parentOf, placed, renamed, tagsIn, within } from './folders.js';

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return el;
};
const api = async (path, opts) => {
  const r = await fetch(path, opts);
  const ct = r.headers.get('content-type') ?? '';
  const body = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
};
// text to save or copy: an error answer throws, so it never ends up inside the file
const apiText = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
  return r.text();
};
const toast = (msg, ms = 1900, undo = null) => {
  const t = $('#toast');
  t.textContent = msg;
  if (undo) t.append(h('button', { onclick: () => { t.classList.remove('show'); undo(); } }, 'Undo'));
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), ms);
};

const PLANET_LABELS = { sun: 'Sun', moon: 'Moon', mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto', rahu: 'Rahu', ketu: 'Ketu', asc: 'Ascendant', mc: 'MC' };
// — the sky's own colors: signs by element, bodies by graha —
const SIGN_LIST = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const SIGN_GLYPHS = ['♈︎', '♉︎', '♊︎', '♋︎', '♌︎', '♍︎', '♎︎', '♏︎', '♐︎', '♑︎', '♒︎', '♓︎'];
const ELEMENTS = ['fire', 'earth', 'air', 'water'];
const ELEMENT_COLOR = { fire: '#C0533F', earth: '#58864A', air: '#C79A3B', water: '#4A7FB5' };
const signIdx = (name) => SIGN_LIST.indexOf(name);
const signGlyph = (name) => SIGN_GLYPHS[signIdx(name)] ?? '';
const signElement = (name) => ELEMENTS[signIdx(name) % 4];
const signColor = (name) => ELEMENT_COLOR[signElement(name)] ?? 'var(--ink-3)';
// the one face that actually carries the astrological codepoints as TEXT
// (verified per-glyph against the installed fonts) — used anywhere a symbol
// is drawn, so nothing silently falls back to a color-emoji face
const SYMBOL_FONT = "'Apple Symbols','Segoe UI Symbol','DejaVu Sans',serif";
const PLANET_GLYPH = { sun: '☉', moon: '☽', mercury: '☿', venus: '♀', mars: '♂', jupiter: '♃', saturn: '♄', rahu: '☊', ketu: '☋' };
const PLANET_COLOR = {
  sun: '#C79A3B', moon: '#8FA6C4', mercury: '#58864A', venus: '#C97FA8', mars: '#C0533F',
  jupiter: '#C9793B', saturn: '#4A5568', rahu: '#6B5B95', ketu: '#8B6F47',
};

// place display — the API enriches hits with adminName/countryName
const placeRegion = (c) => [c.adminName, c.countryName ?? c.country].filter(Boolean).join(' · ');
const placeLabel = (c) => [c.name, c.adminName, c.countryName ?? c.country].filter(Boolean).join(', ');
const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const dms = (d) => `${Math.floor(d)}°${String(Math.floor((d % 1) * 60)).padStart(2, '0')}′`;
const dt = (d) => new Date(d).toISOString().slice(0, 10);
// today on the reader's own calendar (dt() gives the UTC day, a day off in the evening west of Greenwich)
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// a year being typed into a date field passes through 0002, 0020 and 0202: only the app's 1800–2399 count
const inYears = (day) => day >= '1800' && day < '2400';

// ————— state —————
const S = { profiles: [], cats: [], sel: null, tab: 'vedic', cast: null, castSlug: null, mountedSlug: null, paneEl: null, tabsEl: null, filter: '', avatarOpts: null };
// The browser's storage can be full or switched off. The app then works on without remembering:
// `keep` says whether the value was kept.
const keep = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };
const store = {
  get: (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } },
  set: (k, v) => keep(k, JSON.stringify(v)),
  drop: (k) => keep(k, null),
};

// ————— avatar —————
function avatarSVG(p, size = 34) {
  const a = p.avatar ?? {};
  const color = a.color ?? '#8b8894';
  const ink = a.ink ?? '#ffffff';
  const label = a.glyph || p.initials || (p.name ?? '?').split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 2);
  const shapes = {
    circle: `<circle cx="17" cy="17" r="16"/>`,
    squircle: `<rect x="1.5" y="1.5" width="31" height="31" rx="9"/>`,
    diamond: `<path d="M17 1 L33 17 L17 33 L1 17 Z"/>`,
    hex: `<path d="M17 1.5 L30.5 9.25 V24.75 L17 32.5 L3.5 24.75 V9.25 Z"/>`,
  };
  const fs = a.glyph ? 16 : 12;
  // Georgia carries NONE of the astro symbols — every glyph fell back to
  // whatever the system picked (color emoji for ♀/♂), and canvas measured
  // a different face than SVG painted, so the centering drifted too.
  // One symbol stack for both the measurement and the render.
  const family = a.glyph ? SYMBOL_FONT : 'ui-monospace,Menlo,monospace';
  // Center with SVG's own dominant-baseline rather than a canvas measurement.
  // The old inkCenter() measured the glyph's ink box with measureText, cached
  // the offset — and at boot the symbol font often had not loaded yet, so the
  // glyph avatars (☉ ♂ ✶) were measured against a fallback face and cached
  // mis-centered for the whole session. The initials (a monospace font, always
  // ready) looked fine, which is why only the glyph people drifted. This is
  // font-timing-proof: the renderer does the centering, no JS measurement.
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Dead-centre on (17,17); no stroke (the old outline made the glyphs look heavy
  // and slightly off). Glyphs read fine at their natural weight; initials keep a
  // little weight so two letters stay legible at 12px.
  const weight = a.glyph ? 400 : 650;
  const el = h('span');
  el.innerHTML = `<svg viewBox="0 0 34 34" style="display:block;flex:none;width:${size}px;height:${size}px">
    <g fill="${esc(color)}">${shapes[a.shape ?? 'circle'] ?? shapes.circle}</g>
    <text x="17" y="17" text-anchor="middle" dominant-baseline="central"
      font-family="${family}" font-size="${fs}" fill="${esc(ink)}"
      font-weight="${weight}">${esc(label)}</text></svg>`;
  return el.firstChild;
}
// (avatarSVG now centers via SVG dominant-baseline; the old canvas ink-metric
// helper was removed — it cached wrong offsets when the symbol font loaded late.)

// ————— PNG export (client-side svg → canvas) —————
async function downloadPNG(svgEl, filename, { transparent = false, scale = 2 } = {}) {
  const clone = svgEl.cloneNode(true);
  const ink = transparent ? getComputedStyle(svgEl).color : '#1c1b22';
  clone.style.color = ink;
  // the bodygraph's Personality column keeps the theme's ink too
  if (transparent) clone.style.setProperty('--hd-p', getComputedStyle(svgEl).getPropertyValue('--hd-p'));
  // resolve var(--panel) fills for canvas rendering
  const panel = transparent ? 'rgba(0,0,0,0)' : '#ffffff';
  clone.querySelectorAll('[fill^="var("]').forEach((n) => n.setAttribute('fill', panel));
  // resolve var(--bg) text halos the same way (SVG-as-image sees no app CSS)
  clone.querySelectorAll('text').forEach((n) => {
    if ((n.getAttribute('style') || '').includes('var(--bg')) n.setAttribute('style', n.getAttribute('style').replace(/var\(--bg[^)]*\)/g, panel === 'rgba(0,0,0,0)' ? 'rgba(0,0,0,0)' : '#ffffff'));
  });
  const vb = clone.viewBox.baseVal;
  // iOS Safari refuses canvases past ~16.7M pixels — clamp so the big
  // plates still export on the phone instead of failing silently
  const s = Math.min(scale, Math.sqrt(15.5e6 / ((vb?.width || 460) * (vb?.height || 460))));
  const w = Math.round((vb?.width || 460) * s), hgt = Math.round((vb?.height || 460) * s);
  clone.setAttribute('width', w); clone.setAttribute('height', hgt);
  const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = blobUrl; });
  const canvas = h('canvas', { width: w, height: hgt });
  const ctx = canvas.getContext('2d');
  if (!transparent) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, hgt); }
  ctx.drawImage(img, 0, 0, w, hgt);
  URL.revokeObjectURL(blobUrl);
  const a = h('a', { href: canvas.toDataURL('image/png'), download: filename });
  a.click();
}
// ————— dialogs: all of them open in #modal-root —————
// A selection dragged out of a field ends as a click on the overlay behind the dialog, which would close it: only a
// press that began on the overlay counts.
let pressedOn = null, releasedOn = null;
document.addEventListener('pointerdown', (e) => { pressedOn = e.target; }, true);
document.addEventListener('pointerup', (e) => { releasedOn = e.target; }, true);
document.addEventListener('click', (e) => { if (e.target.classList?.contains('overlay') && (e.target !== pressedOn || e.target !== releasedOn)) e.stopPropagation(); }, true);
// While one is open, Tab stays in it. When it closes, the focus goes back to where it was.
const dialogs = $('#modal-root'), cameFrom = new WeakMap();
dialogs.addEventListener('focusin', (e) => {
  const box = [...dialogs.children].find((b) => b.contains(e.target));
  if (!cameFrom.has(box)) cameFrom.set(box, e.relatedTarget);
});
new MutationObserver((changes) => {
  const open = [...dialogs.children], top = open.at(-1), back = cameFrom.get(changes.flatMap((c) => [...c.removedNodes]).at(-1));
  if (top && !cameFrom.has(top)) cameFrom.set(top, document.activeElement);   // nothing in it took the focus
  $('.layout').inert = open.length > 0;
  open.forEach((b) => { b.inert = b !== top; });
  if (!back) return;
  if (document.activeElement === document.body) back.focus({ preventScroll: true });
  else if (top && !cameFrom.get(top)) cameFrom.set(top, back);   // it opened in place of the one that closed
}).observe(dialogs, { childList: true });
// Escape with the focus nowhere (after a press on a dialog's own blank part, say) is meant for the one on top, and
// closes only that: what is under it listens too
document.addEventListener('keydown', (e) => {
  const top = dialogs.lastElementChild;
  if (e.key !== 'Escape' || e.target !== document.body || !top) return;
  top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (!top.isConnected) e.stopImmediatePropagation();
});

// ————— lightbox (click any chart → full-screen) —————
function openLightbox(svgEl) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true);
  clone.removeAttribute('width');
  clone.removeAttribute('height');
  clone.style.width = '100%';
  clone.style.height = '100%';
  const box = h('div', {
    class: 'lightbox',
    onclick: () => { box.remove(); document.removeEventListener('keydown', onEsc); },
  }, h('div', { class: 'lightbox-inner' }, clone));
  const onEsc = (e) => { if (e.key === 'Escape') { box.remove(); document.removeEventListener('keydown', onEsc); } };
  document.addEventListener('keydown', onEsc);
  $('#modal-root').append(box);
}
function zoomable(holder) {
  holder.classList.add('zoomable');
  holder.title = 'Click to enlarge';
  holder.addEventListener('click', () => openLightbox(holder.querySelector('svg')));
  return holder;
}

function pngButtons(getSvgEl, base) {
  return h('span', { style: 'display:inline-flex;gap:6px' },
    h('button', { class: 'btn sm', title: 'White background', onclick: () => { const s = getSvgEl(); if (s) downloadPNG(s, `${base}.png`, { scale: 3 }); } }, 'PNG ⤓'),
    h('button', { class: 'btn sm', title: 'Transparent, current theme ink', onclick: () => { const s = getSvgEl(); if (s) downloadPNG(s, `${base}-transparent.png`, { transparent: true, scale: 3 }); } }, 'PNG ⌀'),
  );
}
async function svgElFromUrl(url) {
  const text = await apiText(url);
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  return doc.documentElement;
}
async function downloadPNGFromUrl(url, filename) {
  try {
    // 3× (pixel-clamped in downloadPNG) — the plates carry 8–11px labels,
    // and 2× left them soft once zoomed
    await downloadPNG(await svgElFromUrl(url), filename, { scale: 3 });
    toast('Saved ' + filename);
  } catch (e) { toast('PNG failed: ' + e.message); }
}
function downloadText(text, filename, mime = 'text/markdown') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// PDF: title page header + optional chart image + the markdown text, paginated
// The PDF's built-in fonts stop at the Western character set, and one character
// past it makes jsPDF print the WHOLE line as spaced-out garbage that runs off the
// page. So those become plain stand-ins first; accented letters keep their base.
const PDF_OFF_FONT = /[^\x00-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu;
const PDF_SWAP = { '′': "'", '→': '->', '←': '<-', '↔': '<->', '−': '-', '●': '*', '○': 'o', '★': '*', '♥': 'love', '≈': '~', '≠': 'is not', '⚠': '!', '℞': 'R' };
const pdfText = (s) => String(s)
  .replace(PDF_OFF_FONT, (c) => PDF_SWAP[c] ?? c.normalize('NFD').replace(/\p{M}/gu, ''))
  .replace(PDF_OFF_FONT, '?');

async function exportPDF(mdUrl, imgUrl, filename, headerLines, mdText = null) {
  if (!window.jspdf?.jsPDF) { toast('PDF library still loading — try again'); return; }
  toast('Building PDF…');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' }); // 595 × 842
  const W = 595, M = 46;
  let y = M;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  for (const l of doc.splitTextToSize(pdfText(headerLines[0]), W - 2 * M)) { doc.text(l, M, y); y += 18; }
  y += 2;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110);
  for (const l of headerLines.slice(1)) { doc.text(pdfText(l), M, y); y += 13; }
  doc.setTextColor(0);
  if (imgUrl) {
    try {
      const svgEl = await svgElFromUrl(imgUrl);
      const vb = svgEl.viewBox.baseVal;
      const scale = 2;
      svgEl.style.color = '#1c1b22';
      svgEl.querySelectorAll('[fill^="var("]').forEach((n) => n.setAttribute('fill', '#ffffff'));
      svgEl.setAttribute('width', vb.width * scale); svgEl.setAttribute('height', vb.height * scale);
      const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgEl)], { type: 'image/svg+xml' }));
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = blobUrl; });
      const canvas = h('canvas', { width: vb.width * scale, height: vb.height * scale });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(blobUrl);
      const iw = W - 2 * M;
      const ih = iw * (vb.height / vb.width);
      const maxH = 842 - y - M;
      const fh = Math.min(ih, maxH), fw = fh * (vb.width / vb.height);
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', (W - fw) / 2, y + 8, fw, fh);
      doc.addPage(); y = M;
    } catch { /* image is optional — the text still exports */ }
  }
  const md = mdText ?? await apiText(mdUrl);
  doc.setFont('courier', 'normal'); doc.setFontSize(7.6);
  for (const rawLine of md.split('\n')) {
    const isH = /^#{1,3} /.test(rawLine);
    doc.setFont('courier', isH ? 'bold' : 'normal');
    const wrapped = doc.splitTextToSize(pdfText(rawLine.replace(/^#+ /, '').replace(/\*\*/g, '')) || ' ', W - 2 * M);
    for (const l of wrapped) {
      if (y > 842 - M) { doc.addPage(); y = M; }
      doc.text(l, M, y);
      y += isH ? 12 : 9.5;
    }
  }
  doc.save(filename);
  if (pdfText(md).split('?').length > md.split('?').length) toast('PDF saved. Its font has no letters for some of the text, so they show as “?”. Save .md keeps them all.', 7000);
}

// ————— sidebar —————
async function fetchPeople() { [S.profiles, S.cats] = await Promise.all([api('/api/profiles'), api('/api/categories')]); }
async function loadProfiles() {
  await fetchPeople();
  renderSidebar();
}
function collapsedSet() { return new Set(store.get('cd-collapsed', [])); }

// A small download icon (inline SVG, currentColor — no emoji codepoints, same
// reasoning as the chrome icons: a typed glyph would fall back to a color emoji).
function downloadIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M12 3v11M12 14l-4-4M12 14l4-4M5 19h14"/>';
  return svg;
}

/**
 * Per-category export popup. The same three shapes as the dashboard card
 * (archive · research .md · research .csv) but scoped to one section, opened
 * straight from its sidebar header so nobody has to leave the list. Shares
 * the section-pick with the dashboard card via the same localStorage key.
 */
function categoryExportModal(catKey, catLabel, count) {
  const SECTION_OPTS = [
    ['vedic', 'Vedic'], ['dashas', 'Dasha timeline'], ['human-design', 'Human Design'],
    ['matrix', 'Matrix'], ['atlas', 'Everything'],
  ];
  const picked = new Set(store.get('cd-bulk-sections', ['vedic']));
  const secWrap = h('div', { class: 'varga-pick' });
  const drawSecs = () => secWrap.replaceChildren(...SECTION_OPTS.map(([k, label]) => h('button', {
    class: 'pill' + (picked.has(k) ? ' on' : ''),
    onclick: () => {
      if (k === 'atlas') { picked.clear(); picked.add('atlas'); }
      else { picked.delete('atlas'); picked.has(k) && picked.size > 1 ? picked.delete(k) : picked.add(k); }
      store.set('cd-bulk-sections', [...picked]); drawSecs();
    },
  }, label)));
  drawSecs();

  const whereI = h('input', { type: 'text', placeholder: 'e.g. moon.nakshatra=Magha', autocomplete: 'off' });

  const qs = (extra) => {
    const q = new URLSearchParams();
    if (catKey !== '_other') q.set('category', catKey);
    if (whereI.value.trim()) q.set('where', whereI.value.trim());
    for (const [k, v] of Object.entries(extra ?? {})) if (v) q.set(k, v);
    return q.toString();
  };
  const base = () => `chart-desk-${catKey}-${new Date().toISOString().slice(0, 10)}`;
  const save = async (path, ext, extra) => {
    try {
      const r = await fetch(`${path}?${qs(extra)}`);
      if (!r.ok) { toast((await r.json().catch(() => ({}))).error ?? `export failed (${r.status})`); return; }
      downloadText(await r.text(), `${base()}.${ext}`, ext === 'csv' ? 'text/csv' : 'text/markdown');
      toast('Saved'); close();
    } catch (e) { toast(`Export failed: ${e.message}`); }
  };
  const open = (path, extra) => window.open(`${path}?${qs(extra)}`, '_blank');
  const secList = () => [...picked].join(',');

  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) close(); } },
    h('div', { class: 'modal', style: 'max-width:440px' },
      h('h3', {}, `Export — ${catLabel} `, h('span', { class: 'glance-varga' }, `${count} ${count === 1 ? 'person' : 'people'}`)),
      h('p', { class: 'md-note', style: 'margin:-4px 0 14px' }, 'Everything computes here; nothing leaves this computer.'),

      h('div', { class: 'field' },
        h('label', {}, 'Archive — full charts, one file'),
        secWrap,
        h('div', { class: 'bulk-acts', style: 'margin-top:10px' },
          h('button', { class: 'btn sm', onclick: () => open('/api/archive.md', { sections: secList() }) }, 'Open'),
          h('button', { class: 'btn sm primary', onclick: () => save('/api/archive.md', 'md', { sections: secList() }) }, 'Save archive .md'))),

      h('hr', { style: 'border:none;border-top:1px solid var(--line);margin:16px 0' }),

      h('div', { class: 'field' },
        h('label', {}, 'Research table — one row per person + counts'),
        h('div', { class: 'bulk-acts', style: 'margin-top:2px' },
          h('button', { class: 'btn sm', onclick: () => open('/api/research.md') }, 'Open table'),
          h('button', { class: 'btn sm', onclick: () => save('/api/research.md', 'md') }, 'Save .md'),
          h('button', { class: 'btn sm', onclick: () => save('/api/research.csv', 'csv') }, 'Save .csv'))),

      h('div', { class: 'field', style: 'margin-top:6px' },
        h('label', {}, 'Narrow by placement (optional)'), whereI,
        h('p', { class: 'hint', style: 'margin-top:4px' }, 'field=value — moon.nakshatra=Magha · moon.lord=Ketu · d9.venus.sign=Pisces. Applies to both.')),

      h('div', { class: 'modal-foot' },
        h('div', { class: 'right' }, h('button', { class: 'btn', onclick: () => close() }, 'Close'))),
    ));
  const close = () => modal.remove();
  $('#modal-root').append(modal);
}

/**
 * Parse a pasted people-list (the Markdown table from import-template.md) into
 * the shape /api/profiles/import wants. Lenient: columns in any order, optional
 * ones may be blank; a Place cell that is "lat, lon, tz" is read as coordinates.
 */
function parsePeopleTable(text, cats = []) {
  const catBy = new Map();
  for (const c of cats) { catBy.set(c.label.toLowerCase(), c.key); catBy.set(c.key.toLowerCase(), c.key); }
  const lines = String(text).split('\n');
  const cells = (l) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((s) => s.trim());
  const isSep = (l) => /-/.test(l) && /^[\s|:-]+$/.test(l);

  let cols = null, hi = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('|')) continue;
    const c = cells(lines[i]).map((x) => x.toLowerCase());
    if (c.includes('name') && c.includes('date')) { cols = c; hi = i; break; }
  }
  if (hi < 0) return { people: [], warnings: ['No table found — keep the header row: | Name | Date | Time | Place | Category | Tags | Notes |'] };

  const at = (name) => cols.indexOf(name);
  const [iName, iDate, iTime, iPlace, iCat, iTags, iNotes, iLat, iLon, iTz] =
    ['name', 'date', 'time', 'place', 'category', 'tags', 'notes', 'lat', 'lon', 'tz'].map(at);
  const people = [];
  for (let i = hi + 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l.includes('|') || isSep(l)) continue;
    const c = cells(l);
    const name = (c[iName] ?? '').trim();
    if (!name) continue;
    const p = { name, date: (c[iDate] ?? '').trim() };
    const t = iTime >= 0 ? (c[iTime] ?? '').trim() : '';
    if (t) p.time = t; else p.timeUnknown = true;
    if (iLat >= 0 && iLon >= 0 && c[iLat]?.trim() && c[iLon]?.trim()) {
      p.lat = c[iLat].trim(); p.lon = c[iLon].trim(); p.tz = (c[iTz] ?? '').trim();
    } else if (iPlace >= 0 && c[iPlace]?.trim()) {
      const pv = c[iPlace].trim();
      const parts = pv.split(',').map((s) => s.trim());
      if (parts.length >= 3 && !Number.isNaN(parseFloat(parts[0])) && !Number.isNaN(parseFloat(parts[1])) && parts[2].includes('/')) {
        p.lat = parts[0]; p.lon = parts[1]; p.tz = parts.slice(2).join(', ');
      } else p.place = pv;
    }
    if (iCat >= 0 && c[iCat]?.trim()) { const r = c[iCat].trim(); p.category = catBy.get(r.toLowerCase()) ?? r; }
    if (iTags >= 0 && c[iTags]?.trim()) p.tags = c[iTags].split(',').map((x) => x.trim()).filter(Boolean);
    if (iNotes >= 0 && c[iNotes]?.trim()) p.notes = c[iNotes].trim();
    people.push(p);
  }
  return { people, warnings: people.length ? [] : ['Found the header but no data rows below the |---| line.'] };
}

// Import people from a pasted list. Previews (dry-run) before writing.
async function importModal() {
  const cats = S.cats ?? [];
  let parsed = null;

  const catSel = h('select', {},
    h('option', { value: '' }, 'if a row leaves it blank → Other'),
    ...cats.map((c) => h('option', { value: c.key }, c.label)));
  const tagsI = h('input', { type: 'text', placeholder: 'e.g. scraped (optional)' });
  const updateChk = h('input', { type: 'checkbox' });
  const ta = h('textarea', { rows: '9', placeholder: 'Paste your list here…\n| Name | Date | Time | Place | Category | Tags |\n|---|---|---|---|---|---|\n| … | 1990-06-15 | 14:30 | Lisbon, Portugal | Research | scraped |', style: 'width:100%;font-family:var(--mono);font-size:12px;line-height:1.5' });
  const result = h('div', { class: 'import-result' });

  const bodyFor = (dryRun) => JSON.stringify({
    dryRun, category: catSel.value || undefined,
    tags: tagsI.value.split(',').map((t) => t.trim()).filter(Boolean),
    onExisting: updateChk.checked ? 'update' : 'skip',
    people: parsed?.people ?? [],
  });
  const post = (dryRun) => fetch('/api/profiles/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: bodyFor(dryRun) }).then((r) => r.json());

  const importBtn = h('button', { class: 'btn primary', onclick: commit }, 'Import');
  importBtn.disabled = true;

  function summary(d) {
    const line = (label, arr, cls) => (arr.length
      ? h('p', { class: `imp-line ${cls}` }, h('span', { class: 'lbl' }, `${arr.length} ${label}: `),
          arr.map((x) => `${x.name}${x.reason ? ` — ${x.reason}` : ''}`).join(' · '))
      : null);
    result.replaceChildren(...[
      line(d.dryRun ? 'ready to add' : 'added', d.created, 'imp-add'),
      line('to update', d.updated, 'imp-upd'),
      line('already here (skipped)', d.skipped, 'imp-skip'),
      line('couldn’t read', d.errors, 'imp-err'),
    ].filter(Boolean));
    const n = d.created.length + d.updated.length;
    importBtn.disabled = n === 0;
    importBtn.textContent = n ? `Import ${n} ${n === 1 ? 'person' : 'people'}` : 'Import';
  }
  async function preview() {
    parsed = parsePeopleTable(ta.value, cats);
    if (!parsed.people.length) { result.replaceChildren(h('p', { class: 'warnnote' }, parsed.warnings[0])); importBtn.disabled = true; return; }
    result.replaceChildren(h('p', { class: 'md-note' }, `Checking ${parsed.people.length}…`));
    try { summary(await post(true)); } catch (e) { result.replaceChildren(h('p', { class: 'warnnote' }, `Preview failed: ${e.message}`)); }
  }
  async function commit() {
    try {
      const d = await post(false);
      const n = d.created.length + d.updated.length;
      await loadProfiles(); renderSidebar();
      toast(`Imported ${n} ${n === 1 ? 'person' : 'people'}`);
      close();
    } catch (e) { toast(`Import failed: ${e.message}`); }
  }
  const downloadTemplate = async () => {
    try { downloadText(await apiText('/import-template.md'), 'chart-desk-import-template.md', 'text/markdown'); toast('Template saved to Downloads'); }
    catch { window.open('/import-template.md', '_blank'); }
  };
  // re-preview when the list changes so the count stays honest
  ta.addEventListener('input', () => { importBtn.disabled = true; });

  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) close(); } },
    h('div', { class: 'modal', style: 'max-width:580px' },
      h('h3', {}, 'Import people'),
      h('p', { class: 'md-note', style: 'margin:-4px 0 12px' },
        'Paste a list of names and birth details. A city name is enough — the app finds the coordinates and timezone. It previews before adding anything; nothing leaves this computer.'),
      h('div', { class: 'bulk-acts', style: 'margin:0 0 14px' },
        h('button', { class: 'btn sm', onclick: downloadTemplate }, 'Download the blank template'),
        h('a', { href: '/import-template.md', target: '_blank', rel: 'noopener', class: 'btn sm', style: 'text-decoration:none' }, 'See the format')),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Default category'), catSel),
        h('div', { class: 'field' }, h('label', {}, 'Default tags for all'), tagsI)),
      h('label', { class: 'check', style: 'margin:2px 0 12px' }, updateChk, ' Update people who already exist (otherwise they’re skipped)'),
      h('div', { class: 'field' }, h('label', {}, 'Your list'), ta),
      result,
      h('div', { class: 'modal-foot' },
        h('button', { class: 'btn', onclick: () => close() }, 'Cancel'),
        h('div', { class: 'right' },
          h('button', { class: 'btn', onclick: preview }, 'Preview'),
          importBtn)),
    ));
  const close = () => modal.remove();
  $('#modal-root').append(modal);
}

/** The people of a section; '_other' = those whose section is gone */
const peopleIn = (key) => S.profiles.filter((p) => (key === '_other' ? !S.cats.some((c) => c.key === p.category) : p.category === key));
const foldersIn = (key) => foldersOf(peopleIn(key), S.cats.find((c) => c.key === key)?.folders);

function renderSidebar() {
  const list = $('#plist');
  list.innerHTML = '';
  const q = S.filter.toLowerCase();
  const match = (p) => !q || p.name.toLowerCase().includes(q) || (p.tags ?? []).some((t) => t.toLowerCase().includes(q));
  const collapsed = collapsedSet();
  const groups = [...[...S.cats].sort((a, b) => a.order - b.order), { key: '_other', label: 'Uncategorized' }]
    .map((c) => ({ ...c, people: peopleIn(c.key) }));

  for (const g of groups) {
    const people = g.people.filter(match);
    if (!people.length && g.key === '_other') continue;
    const isCol = collapsed.has(g.key) && !q;
    const head = h('button', {
      class: 'cat-label cat-toggle', 'data-cat': g.key, 'aria-expanded': String(!isCol),
      onclick: () => {
        const c = collapsedSet();
        c.has(g.key) ? c.delete(g.key) : c.add(g.key);
        store.set('cd-collapsed', [...c]);
        renderSidebar();
      },
    }, h('span', { class: 'chev' }, isCol ? '▸' : '▾'), `${g.label}`, h('span', { class: 'cat-n' }, String(g.people.length)));
    // onto a section's name: from a folder in it, out of that folder; from another section, in here with their tags as they are
    dropHere(head, (d) => (d.slug ? { run: () => placePerson(d.slug, g.key, g.people.some((p) => p.slug === d.slug) ? null : undefined) }
      : g.key === '_other' ? null : { run: () => moveFolder(d, { cat: g.key, path: leafOf(d.path) }, null) }));
    const row = h('div', { class: 'cat-head' }, head, h('span', { class: 'side-tools' },
      g.key !== '_other' ? h('button', { class: 'side-tool', title: `New folder in ${g.label}`, 'aria-label': `New folder in ${g.label}`, onclick: () => askFolder(row, g.key, '') }, folderPlusIcon()) : null,
      // a light export shortcut on the header row — opens the per-category popup
      g.people.length ? h('button', { class: 'side-tool', title: `Export ${g.label}`, 'aria-label': `Export ${g.label}`, onclick: () => categoryExportModal(g.key, g.label, g.people.length) }, downloadIcon()) : null));
    list.append(row);
    if (!isCol) list.append(...sectionRows(g, people, q));
  }
  if (!list.children.length) list.append(h('div', { class: 'cat-label' }, 'No matches'));

  // "+ section" affordance
  const addWrap = h('div', { class: 'add-section' });
  const openInput = () => {
    const inp = h('input', { type: 'text', placeholder: 'Section name…' });
    const okB = h('button', { class: 'btn sm primary', onclick: submit }, 'Add');
    async function submit() {
      const label = inp.value.trim();
      if (!label) return;
      try {
        S.cats = await api('/api/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) });
        renderSidebar();
        toast(`Section “${label}” added`);
      } catch (e) { toast(e.message); }
    }
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') renderSidebar(); });
    addWrap.replaceChildren(inp, okB);
    inp.focus();
  };
  addWrap.append(h('button', { class: 'btn sm ghost', onclick: openInput }, '+ section'));
  list.append(addWrap);
}

// ————— folders (ui/folders.js has the rules: a folder is a tag) —————
const closedFolders = () => new Set(store.get('cd-folders-closed', []));   // open until you close them, like the sections
const folderName = (path) => cap(leafOf(path));

// A small folder in its people's color. The front leans forward when it is open.
function folderIcon(color, isOpen) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 16');
  svg.setAttribute('class', 'fold-ic');
  svg.setAttribute('aria-hidden', 'true');
  if (color) svg.style.color = color;
  svg.innerHTML = `<path opacity=".55" d="M1 3.2A2.2 2.2 0 0 1 3.2 1h3.6c.6 0 1.1.3 1.5.7L9.5 3h7.3A2.2 2.2 0 0 1 19 5.2v7.6a2.2 2.2 0 0 1-2.2 2.2H3.2A2.2 2.2 0 0 1 1 12.8z"/>`
    + (isOpen ? '<path d="M4.9 7.2h13.7a1 1 0 0 1 1 1.3l-1.5 5.1a2 2 0 0 1-1.9 1.4H2.2a1 1 0 0 1-1-1.3l1.8-5.1a2 2 0 0 1 1.9-1.4z"/>'
      : '<path d="M1 6.2h18v6.6a2.2 2.2 0 0 1-2.2 2.2H3.2A2.2 2.2 0 0 1 1 12.8z"/>');
  return svg;
}
function folderPlusIcon() {
  const svg = downloadIcon();
  svg.innerHTML = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5"/>';
  return svg;
}

/** What is in a section: the folders, then the people in none */
function sectionRows(g, people, q) {
  const folders = foldersIn(g.key), closed = closedFolders(), sel = g.people.find((p) => p.slug === S.sel);
  const inFolder = (path) => (p) => within(folderOf(p) ?? '', path);
  const empty = (path) => {
    const box = h('div', { class: 'cat-empty', 'data-cat': g.key }, 'drop people here');
    dropHere(box, (d) => (d.slug ? { run: () => placePerson(d.slug, g.key, path || undefined) } : null));
    return box;
  };
  const level = (path) => [   // '' = the section itself
    ...folders.filter((f) => parentOf(f) === path).flatMap(folder),
    ...people.filter((p) => (folderOf(p) ?? '') === path).map((p) => personRow(p, g.key))];
  const folder = (path) => {
    const all = g.people.filter(inFolder(path));
    if (q && !people.some(inFolder(path))) return [];
    const isOpen = !!q || !closed.has(`${g.key}/${path}`);
    const rows = isOpen ? level(path) : [];
    return [folderHead(g, path, all, isOpen, !isOpen && sel && inFolder(path)(sel)),
      isOpen ? h('div', { class: 'fold-body' }, rows.length ? rows : empty(path)) : null].filter(Boolean);
  };
  const rows = level('');
  return rows.length ? rows : [empty('')];
}

/** A folder's row, with its tools in the menu behind ⋯ (or a right-click) */
function folderHead(g, path, all, isOpen, holdsOpenPerson) {
  const key = `${g.key}/${path}`, name = folderName(path);
  const icon = folderIcon(colorOf(all), isOpen), chev = h('span', { class: 'chev' }, isOpen ? '▾' : '▸');
  const toggle = h('button', {
    class: 'fold' + (holdsOpenPerson ? ' on' : ''), 'data-folder': key, 'aria-expanded': String(isOpen), draggable: 'true',
    onclick: () => {
      const c = closedFolders();
      c.has(key) ? c.delete(key) : c.add(key);
      store.set('cd-folders-closed', [...c]);
      renderSidebar();
      $(`#plist [data-folder="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });   // the list was drawn again: the keyboard stays on this row
    },
  }, chev, icon, h('span', { class: 'nm' }, name), h('span', { class: 'cat-n' }, String(all.length)));
  dragFrom(toggle, { cat: g.key, path });
  dropHere(toggle, (d, above) => {
    if (d.slug) return { run: () => placePerson(d.slug, g.key, path) };
    if (g.key === '_other' || (d.cat === g.key && within(path, d.path))) return null;   // not into itself
    const into = above ? parentOf(path) : path;
    return { above, run: () => moveFolder(d, { cat: g.key, path: into ? `${into}/${leafOf(d.path)}` : leafOf(d.path) }, above ? path : null) };
  });

  const rename = () => {
    const inp = h('input', { type: 'text', value: name, maxlength: '60', 'aria-label': 'Folder name' });
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const to = normTag(inp.value), up = parentOf(path);
      if (save && to && to !== leafOf(path)) moveFolder({ cat: g.key, path }, { cat: g.key, path: up ? `${up}/${to}` : to });
      else renderSidebar();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => { if (document.hasFocus()) finish(true); });   // another app in front is not a yes
    toggle.replaceWith(h('div', { class: 'fold' }, chev, icon, inp));
    more.remove();
    inp.focus(); inp.select();
  };
  const more = h('button', { class: 'side-tool', title: 'Rename, new folder inside, or remove', 'aria-label': `More for ${name}`, 'aria-haspopup': 'menu' }, '⋯');
  const head = h('div', { class: 'fold-head' }, toggle, h('span', { class: 'side-tools' }, more));
  menuOn(toggle, () => [
    { label: 'Rename', run: rename },
    g.key !== '_other' ? { label: 'New folder inside', run: () => askFolder(head, g.key, path) } : null,
    { label: 'Remove', apart: true, run: () => removeFolder(g, path) },
  ], more);
  return h('div', { class: 'fold-wrap' }, head);
}

/** A row to type a new folder's name in, right under where it was asked for */
function askFolder(after, cat, parent) {
  const list = $('#plist');
  list.querySelector('.fold-new')?.remove();
  const inp = h('input', { type: 'text', placeholder: parent ? `New folder in ${folderName(parent)}…` : 'Folder name…', maxlength: '60', 'aria-label': 'Folder name' });
  const add = async () => {
    const name = normTag(inp.value), path = parent ? `${parent}/${name}` : name;
    if (!name) return;
    if (foldersIn(cat).includes(path)) return toast(`“${folderName(path)}” is already there`);
    await changePeople(async () => {
      await keepFolders({ [cat]: [...foldersIn(cat), path] });
      store.set('cd-folders-closed', [...closedFolders()].filter((k) => !within(`${cat}/${path}`, k)));   // in sight, with the ones it is in
      store.set('cd-collapsed', [...collapsedSet()].filter((k) => k !== cat));
    });
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') row.remove(); });
  const row = h('div', { class: 'add-section fold-new' }, inp, h('button', { class: 'btn sm primary', onclick: add }, 'Add'));
  after.after(row);
  inp.focus();
}

const patchPerson = (p, body) => api(`/api/profiles/${p.slug}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Save these sections' folders in this order. A folder stays when the last person leaves it */
async function keepFolders(lists) {
  const cats = await api('/api/categories');
  const next = cats.map((c) => (lists[c.key] ? { ...c, folders: lists[c.key] } : c));
  if (JSON.stringify(next) === JSON.stringify(cats)) return;
  await api('/api/categories', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
}

/**
 * Change folders or who is in them, starting from what is saved now: this page may have been open for days, and the
 * phone may have changed something since. Then draw the list again, the open person's section and tags above their chart,
 * and the dashboard, which counts them.
 */
async function changePeople(work) {
  try { await fetchPeople(); await work(); } catch (e) { toast(e.message); }
  await loadProfiles().catch(() => {});
  const p = S.profiles.find((x) => x.slug === S.sel);
  if (p) $('#main .head-chips')?.replaceChildren(...headChips(p));
  redrawHome();
}
const redrawHome = () => { if (!S.sel && $('#main .dash-head')) showHome(); };   // only when it is the page that's open
const headChips = (p) => [h('span', { class: 'chip' }, S.cats.find((c) => c.key === p.category)?.label ?? p.category),
  ...(p.tags ?? []).map((t) => h('span', { class: 'chip tag' }, t))];

/** A folder and everyone in it, somewhere else or under another name. before: the folder it lands above, null = the end, undefined = where it is */
const moveFolder = (from, to, before) => changePeople(async () => {
  const same = from.cat === to.cat, was = foldersIn(from.cat), people = peopleIn(from.cat).filter((p) => within(folderOf(p) ?? '', from.path));
  const call = (paths) => renamed(paths, from.path, to.path), name = folderName(to.path);
  if (!(same && from.path === to.path) && foldersIn(to.cat).includes(to.path) && !confirm(`There is already a folder “${name}” there. Put ${folderName(from.path)} in it?`)) return;
  const moving = call(was.filter((p) => within(p, from.path))), left = was.filter((p) => !within(p, from.path));
  // under another name in the same section, whoever has it as a second tag follows too
  await Promise.all((same ? peopleIn(from.cat) : people).map((p) => {
    const tags = call(p.tags ?? []);
    return same && String(tags) === String(p.tags ?? []) ? null : patchPerson(p, { tags, ...(same ? {} : { category: to.cat }) });
  }).filter(Boolean));
  await keepFolders(same ? { [to.cat]: before === undefined ? call(was) : placed(left, moving, before) } : { [from.cat]: left, [to.cat]: placed(foldersIn(to.cat), moving, before) });
  store.set('cd-folders-closed', renamed([...closedFolders()], `${from.cat}/${from.path}`, `${to.cat}/${to.path}`));
  const around = parentOf(to.path);
  if (!same || parentOf(from.path) !== around) toast(`${name} is in ${around ? folderName(around) : S.cats.find((c) => c.key === to.cat).label}`);
});

/** The folder goes, its people stay: in the folder around it, or in none */
const removeFolder = (g, path) => changePeople(async () => {
  const up = parentOf(path), people = peopleIn(g.key).filter((p) => within(folderOf(p) ?? '', path)), n = people.length;
  const stay = `${n === 1 ? 'The person in it stays' : `The ${n} people in it stay`} in ${up ? folderName(up) : `${g.label}, without the tag “${leafOf(path)}”`}.`;
  if (n && !confirm(`Remove the folder “${folderName(path)}”? ${stay}`)) return;
  await Promise.all(people.map((p) => patchPerson(p, { tags: [...renamed([folderOf(p)], path, up), ...p.tags.slice(1)] })));
  await keepFolders({ [g.key]: renamed(foldersIn(g.key), path, up) });
});

function personRow(p, catKey) {
  const inFolder = folderOf(p);   // the folder says the first tag already
  const row = h('button', {
    class: 'person' + (S.sel === p.slug ? ' on' : ''),
    draggable: 'true',
    'data-slug': p.slug, 'data-cat': catKey,
    onclick: () => { location.hash = `#/p/${p.slug}/${S.tab}`; $('#side').classList.remove('open'); },
  },
    avatarSVG(p),
    h('span', { class: 'nm' }, p.name),
    h('span', { class: 'tagrow' },
      (p.tags ?? []).slice(inFolder ? 1 : 0, inFolder ? 3 : 2).map((t) => h('span', { class: 'tagchip', title: t }, leafOf(t)))),
  );
  dragFrom(row, { slug: p.slug });
  dropHere(row, (d) => (d.slug && d.slug !== p.slug ? { above: true, run: () => placePerson(d.slug, catKey, inFolder, p.slug) } : null));
  menuOn(row, () => [
    { label: 'Edit', run: () => personModal(p) },
    { label: 'Move to…', more: () => places(p) },
    { label: 'Remove', apart: true, run: () => removePerson(p.slug) },
  ]);
  return row;
}

/** Every section and folder, for Move to…: the same places a drag can reach */
const places = (p) => [...S.cats].sort((a, b) => a.order - b.order).flatMap((c) => {
  const here = p.category === c.key, folders = foldersIn(c.key);
  const inside = (up) => folders.filter((f) => parentOf(f) === up).flatMap((f) => [f, ...inside(f)]);
  return [{ label: c.label, section: true, on: here && !folderOf(p), run: () => placePerson(p.slug, c.key, here ? null : undefined) },
    ...inside('').map((f) => ({
      label: folderName(f), deep: f.split('/').length, icon: folderIcon(colorOf(peopleIn(c.key).filter((x) => within(folderOf(x) ?? '', f))), false),
      on: here && folderOf(p) === f, run: () => placePerson(p.slug, c.key, f),
    }))];
});

/** Someone leaves the desk, after a question. Undo brings them back as they were, and to the page that was open. True = they are gone */
async function removePerson(slug) {
  let gone = null;
  await changePeople(async () => {
    const p = S.profiles.find((x) => x.slug === slug);
    if (!p || !confirm(`Remove ${p.name}? Their notes and journal go with them. You can undo it right after.`)) return;
    await keepFolders({ [p.category]: foldersIn(p.category) });   // their folder stays, even empty
    const typed = () => [...unsaved.values()].filter((n) => n.slug === slug);
    await Promise.all(typed().map(sendNote));
    gone = { ...await api(`/api/profiles/${slug}`, { method: 'DELETE' }), name: p.name, page: S.sel === slug ? location.hash : null };
    for (const n of typed()) { clearTimeout(n.timer); unsaved.delete(n.id); }   // what could not be saved stays in the browser, in case they come back
  });
  if (!gone) return false;
  if (gone.page) location.hash = '';
  toast(`${gone.name} is removed`, 10_000, () => changePeople(async () => {
    await api('/api/profiles/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: gone.file }) });
    if (gone.page) location.hash = gone.page;
    toast(`${gone.name} is back`);
  }));
  return true;
}

// ————— the menu of a row: a right-click, or its ⋯ —————
let shutMenu = () => {};
/** rows() → [{ label, run } or { label, more: () => rows }, …]. apart: a line above it, on: where they are now */
function menuOn(el, rows, button = null) {
  const open = (x, y, list) => {
    shutMenu();
    const back = document.activeElement, gone = new AbortController(), { signal } = gone;
    const menu = h('div', { class: 'menu', role: 'menu', tabindex: '-1' }, list.filter(Boolean).map((r) => [
      r.apart ? h('hr') : null,
      h('button', {
        role: 'menuitem', class: r.section ? 'sec' : '', ...(r.deep ? { style: `padding-left:${10 + r.deep * 14}px` } : {}), ...(r.on ? { 'aria-current': 'true' } : {}),
        onclick: () => { shutMenu(); if (r.more) open(x, y, r.more()); else if (!r.on) r.run(); },
        onpointermove: (e) => e.currentTarget.focus({ preventScroll: true }), onpointerleave: () => menu.focus({ preventScroll: true }),   // one row lit, by the mouse or the arrows
      }, r.icon, h('span', {}, r.label), r.on ? '✓' : null),
    ]));
    shutMenu = () => {
      shutMenu = () => {};
      gone.abort();
      el.classList.remove('held');
      if (menu.contains(document.activeElement)) back.focus({ preventScroll: true });
      menu.remove();
    };
    const away = (e) => { if (!(e.target instanceof Node) || !(menu.contains(e.target) || button?.contains(e.target))) shutMenu(); };
    document.addEventListener('pointerdown', away, { capture: true, signal });
    for (const what of ['blur', 'resize']) window.addEventListener(what, away, { signal });
    // the list holds still under it: two fingers on a trackpad rarely press without sliding a little
    document.addEventListener('wheel', (e) => { if (!menu.contains(e.target)) e.preventDefault(); }, { passive: false, signal });
    menu.addEventListener('contextmenu', (e) => e.preventDefault());
    menu.addEventListener('keydown', (e) => {
      const all = [...menu.querySelectorAll('button')], at = all.indexOf(document.activeElement);
      const to = { ArrowDown: (at + 1) % all.length, ArrowUp: (at < 0 ? all.length : at) - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); all.at(to).focus(); }
      if (e.key === 'Escape' || e.key === 'Tab') shutMenu();
    });
    el.classList.add('held');
    document.body.append(menu);
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`;
    menu.focus({ preventScroll: true });
  };
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); open(e.clientX, e.clientY, rows()); });
  // on a Mac, Control and a press is a right-click too; Safari's engine sends the press along with it
  el.addEventListener('click', (e) => { if (e.ctrlKey && el.classList.contains('held')) e.stopImmediatePropagation(); }, true);
  button?.addEventListener('click', () => {
    if (el.classList.contains('held')) return shutMenu();
    const r = button.getBoundingClientRect();
    open(r.left, r.bottom + 4, rows());
  });
}

// ————— dragging: a person into a folder or a section, or above another person; a folder into a folder, above one, or onto a section —————
let dragged = null;   // { slug } a person, or { cat, path } a folder
function dragFrom(el, what) {
  el.addEventListener('dragstart', (e) => {
    dragged = what;
    e.dataTransfer.setData('text/plain', what.slug ?? folderName(what.path));
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => { dragged = null; el.classList.remove('dragging'); });
}
/** take(what is dragged, over the top edge?) → { run, above? }, or null when it can't go here. above: it lands over this row, not in it */
function dropHere(el, take) {
  const clear = () => el.classList.remove('dropover', 'dropabove');
  const ask = (e) => { const r = el.getBoundingClientRect(); return dragged && take(dragged, e.clientY < r.top + r.height * 0.3); };
  el.addEventListener('dragover', (e) => {
    const go = ask(e);
    clear();
    if (!go) return;
    e.preventDefault();
    el.classList.add(go.above ? 'dropabove' : 'dropover');
  });
  el.addEventListener('dragleave', clear);
  el.addEventListener('drop', (e) => {
    const go = ask(e);
    clear(); dragged = null;
    if (go) { e.preventDefault(); go.run(); }
  });
}

/**
 * Put someone in a section, before `beforeSlug` or at its end.
 * folder: the one they go in, null = none, undefined = their tags stay as they are
 */
const placePerson = (slug, catKey, folder, beforeSlug = null) => changePeople(async () => {
  const moving = S.profiles.find((p) => p.slug === slug);
  if (!moving) return;
  const had = moving.tags ?? [], tags = folder === undefined || folder === folderOf(moving) ? had : tagsIn(moving, folder);
  const moves = moving.category !== catKey || String(tags) !== String(had), changes = moves ? { category: catKey, tags } : {};
  const siblings = S.profiles.filter((p) => p.category === catKey && p.slug !== slug);
  let idx = siblings.findIndex((p) => p.slug === beforeSlug);
  if (idx < 0) idx = siblings.length;
  siblings.splice(idx, 0, moving);
  const order = orderBetween(siblings[idx - 1], siblings[idx + 1]);
  if (moves) await keepFolders({ [moving.category]: foldersIn(moving.category) });   // the folder they leave stays, even empty
  if (order !== null) await patchPerson(moving, { order, ...changes });
  else await Promise.all(siblings.map((p, i) => (p === moving ? patchPerson(p, { order: i * 10, ...changes })
    : p.order === i * 10 ? null : patchPerson(p, { order: i * 10 }))).filter(Boolean));
  const now = folderOf({ tags });
  if (moves) toast(`${moving.name} is in ${now ? folderName(now) : S.cats.find((c) => c.key === catKey)?.label ?? 'Uncategorized'}`);
});

// ————— router —————
window.addEventListener('hashchange', route);
// a page still loading asks these before it draws: the Sky or the Calculator may have been opened meanwhile
const onSky = () => location.hash === '#/sky';
const onCalc = () => /^#\/calc(\/saved)?(\?|$)/.test(location.hash);
const elsewhere = () => onSky() || onCalc();
async function route() {
  $('#main').classList.remove('sky-mode');
  if (onSky()) {
    S.sel = null;
    S.mountedSlug = null;
    renderSidebar();
    return showSky();
  }
  if (onCalc()) {
    S.sel = null;
    S.mountedSlug = null;
    renderSidebar();
    return showCalc();
  }
  const m = location.hash.match(/^#\/p\/([a-z0-9-]+)(?:\/([a-z-]+))?/);
  if (m) {
    S.sel = m[1];
    S.tab = m[2] ?? 'vedic';
    if (S.tab === 'vargas') {   // the Vargas tab moved inside the charts page
      store.set('cd-varga', 'all'); S.tab = 'vedic';
      history.replaceState(null, '', `#/p/${m[1]}/vedic`);
    }
    renderSidebar();
    await showProfile(m[1]);
  } else {
    S.sel = null;
    renderSidebar();
    showHome();
  }
}

// ————— the Sky page: a planetarium (ui/sky.js, loaded on first visit) —————
async function showSky() {
  const main = $('#main');
  main.classList.add('sky-mode');
  main.replaceChildren(h('p', { class: 'md-note', style: 'padding:20px' }, 'Opening the sky…'));
  try {
    const { mountSky } = await import('./sky.js');
    if (!onSky()) return;
    await mountSky(main, {
      h, api, store, toast, SIGN_LIST, SIGN_GLYPHS, signColor, SYMBOL_FONT, placeLabel, dms,
      PLANET_COLOR: SKY_COLOR, PLANET_GLYPH: SKY_GLYPH, PLANET_LABELS, profiles: () => S.profiles,
    });
  } catch (e) {
    if (onSky()) main.replaceChildren(h('p', { class: 'warnnote', style: 'padding:20px' }, e.message));
  }
}

// ————— the Calculator: gematria in 22 ciphers (ui/calc.js, loaded on first visit) —————
async function showCalc() {
  const main = $('#main');
  main.replaceChildren(h('p', { class: 'md-note', style: 'padding:20px' }, 'Opening the calculator…'));
  try {
    const { mountCalc } = await import('./calc.js');
    if (onCalc()) await mountCalc(main, { h, api, store, drafts, toast, downloadText });
  } catch (e) {
    if (onCalc()) main.replaceChildren(h('p', { class: 'warnnote', style: 'padding:20px' }, e.message));
  }
}

// ————— the sky right now (dashboard) —————
// Where every body is, in both zodiacs, and how long it stays: the bar runs
// from the moment it entered its sign to the moment it leaves, filled up to
// now. Re-read every minute while the dashboard is up; tap a row for the
// exact times. Vedic = the nine grahas (Lahiri); tropical adds the outers.
// The date and time fields on the Vedic card read any other moment instead,
// both cards together; Now goes back to the live sky.
const SKY_GLYPH = { ...PLANET_GLYPH, uranus: '♅', neptune: '♆', pluto: '♇' };
const SKY_COLOR = { ...PLANET_COLOR, uranus: '#4A8E92', neptune: '#5A78A8', pluto: '#7D4E5E' };
const skyDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const skyMonth = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const skyClock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const skyFull = (ms) => `${skyDay.format(ms)}, ${new Date(ms).getFullYear()} · ${skyClock.format(ms)}`;
// a moment near now, as briefly as stays exact enough (past or future)
const skyWhen = (ms, now) => {
  const away = Math.abs(ms - now);
  if (away < 2 * 86400e3) return `${skyDay.format(ms)} ${skyClock.format(ms)}`;
  if (new Date(ms).getFullYear() === new Date(now).getFullYear()) return skyDay.format(ms);
  if (away < 730 * 86400e3) return `${skyDay.format(ms)}, ${new Date(ms).getFullYear()}`;
  return skyMonth.format(ms);
};
// a length of time, in the one unit that reads at a glance
const skySpan = (ms) => {
  const hrs = ms / 3600e3, days = hrs / 24;
  if (hrs < 1) return `${Math.max(1, Math.round(ms / 60e3))}m`;
  if (hrs < 24) return `${Math.floor(hrs)}h`;
  if (days < 3) return `${Math.floor(days)}d ${Math.floor(hrs % 24)}h`;
  if (days < 60) return `${Math.round(days)}d`;
  if (days < 730) return `${Math.round(days / 30.44)}mo`;
  const y = days / 365.25;
  return y < 10 ? `${y.toFixed(1)}y` : `${Math.round(y)}y`;
};
// the same, spelled out for the tap-open detail ("64 days", "1.4 years")
const skyLong = (ms) => {
  const days = ms / 86400e3;
  if (days < 3) return skySpan(ms);
  if (days < 365) return `${Math.round(days)} days`;
  const y = days / 365.25;
  return `${y < 10 ? y.toFixed(1) : Math.round(y)} years`;
};
const skySign = (name) => h('span', { class: 'sky-sym', style: `--pc:${signColor(name)}`, title: name }, signGlyph(name));

function skyRow(r, zodiac, sky, open, redraw) {
  const id = `${zodiac}:${r.key}`;
  const isOpen = open.has(id);
  const now = Date.parse(sky.at);
  const since = r.stay.since ? Date.parse(r.stay.since) : null;
  const until = r.stay.until ? Date.parse(r.stay.until) : null;
  const share = since && until ? Math.min(1, Math.max(0, (now - since) / (until - since))) : null;
  // leaving into the sign BEHIND it = a retrograde exit
  const back = r.stay.to && (signIdx(r.stay.to) - signIdx(r.sign) + 12) % 12 === 11;
  const nk = r.nakshatra;
  const label = zodiac === 't' && r.key === 'rahu' ? 'North Node' : PLANET_LABELS[r.key];
  const toggle = () => { isOpen ? open.delete(id) : open.add(id); redraw(); };

  const detail = [];
  if (isOpen) {
    detail.push(h('div', {}, since
      ? `In ${r.sign} since ${skyFull(since)}${r.stay.from ? `, from ${r.stay.from}` : ''}`
      : `In ${r.sign} for longer than the search window`));
    detail.push(h('div', {}, until
      ? `Leaves ${skyFull(until)} ${back ? 'back into' : 'for'} ${r.stay.to}${since ? ` — ${skyLong(until - since)} in the sign` : ''}`
      : 'Stays past the search window'));
    if (nk) {
      const padaAt = nk.padaUntil ? Date.parse(nk.padaUntil) : null;
      const nakAt = nk.until ? Date.parse(nk.until) : null;
      detail.push(h('div', {}, `${nk.name} (lord ${nk.lord}), pada ${nk.pada}`
        + (padaAt && nakAt && padaAt < nakAt - 60e3 ? ` · pada ${nk.padaNext} from ${skyFull(padaAt)}` : '')
        + (nakAt ? ` · ${nk.next} from ${skyFull(nakAt)}` : '')));
    }
    if (r.retro && (r.retroSince || r.directOn)) {
      detail.push(h('div', {}, `Retrograde${r.retroSince ? ` since ${skyFull(Date.parse(r.retroSince))}` : ''}`
        + (r.directOn ? ` · turns direct ${skyFull(Date.parse(r.directOn))}` : '')));
    } else if (r.nextRetro) {
      detail.push(h('div', {}, `Next retrograde ${skyFull(Date.parse(r.nextRetro))}`));
    } else if (r.key === 'rahu' || r.key === 'ketu') {
      detail.push(h('div', {}, 'Mean node — always retrograde'));
    }
    detail.push(h('div', { class: 'dim' }, `Moving ${Math.abs(r.speed).toFixed(r.key === 'moon' ? 1 : 2)}°/day${r.retro ? ', backward' : ''}`));
  }

  return h('div', {
    class: 'sky-row' + (isOpen ? ' open' : ''), role: 'button', tabindex: '0', 'aria-expanded': String(isOpen),
    onclick: toggle,
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } },
  },
    h('span', { class: 'sky-sym sky-mark', style: `--pc:${SKY_COLOR[r.key] ?? 'var(--ink-3)'}` }, SKY_GLYPH[r.key] ?? '·'),
    h('span', { class: 'sky-name' }, label,
      r.retro ? h('span', { class: 'sky-retro', title: 'retrograde' }, '℞') : null,
      r.directOn ? h('span', { class: 'sky-note' }, `until ${skyWhen(Date.parse(r.directOn), now)}`) : null),
    h('span', { class: 'sky-pos' }, skySign(r.sign), ` ${r.sign} `, h('span', { class: 'sky-deg' }, dms(r.degInSign))),
    h('div', { class: 'sky-sub' },
      h('span', { class: 'sky-left' }, nk ? `${nk.name} p${nk.pada}` : since ? `since ${skyWhen(since, now)}` : ''),
      h('span', { class: 'bar-track', title: since && until ? `${Math.round(share * 100)}% of its time in ${r.sign}` : '' },
        share === null ? null : h('span', { class: 'bar-fill', style: `width:${share * 100}%;background:${signColor(r.sign)}` })),
      until ? h('span', { class: 'sky-until' }, `${skySpan(until - now)} ${back ? '←' : '→'} `, skySign(r.stay.to),
        h('span', { class: 'sky-date' }, ` ${skyWhen(until, now)}`)) : null),
    isOpen ? h('div', { class: 'sky-detail' }, detail) : null,
  );
}

function skyCards() {
  const vedic = h('div', { class: 'card sky-card' });
  const tropical = h('div', { class: 'card sky-card' });
  const open = (S.skyOpen ??= new Set());
  // S.skyAt: null = the live sky, re-read every minute; a ms value = the moment
  // picked in the date and time fields (kept while the app stays open)
  const two = (n) => String(n).padStart(2, '0');
  const dayIn = h('input', { type: 'date', min: '1800-01-01', max: '2399-12-31', 'aria-label': 'Date to read the sky on' });
  const timeIn = h('input', { type: 'time', 'aria-label': 'Time' });
  const nowBtn = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { S.skyAt = null; load(); } }, 'Now');
  let pickTimer = 0;   // running while something typed waits to be read
  const pick = () => {
    clearTimeout(pickTimer);
    pickTimer = setTimeout(() => {
      pickTimer = 0;
      const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayIn.value);
      if (!d || +d[1] < 1800 || +d[1] > 2399) { draw(); return; }   // a year still being typed
      const [hh, mm] = /^\d{2}:\d{2}/.test(timeIn.value) ? timeIn.value.split(':').map(Number) : [12, 0];
      S.skyAt = +new Date(+d[1], +d[2] - 1, +d[3], hh, mm);   // local time, as the fields read
      load();
    }, 250);
  };
  for (const f of [dayIn, timeIn]) {
    f.addEventListener('input', pick); f.addEventListener('change', pick);
    f.addEventListener('blur', () => { if (!pickTimer) draw(); });   // a date left half typed goes back to the moment on screen
  }
  // the heads stay put across redraws, so a field being typed in keeps its focus
  const vTitle = h('h3', {}), vMeta = h('span', { class: 'sky-meta' });
  const tTitle = h('h3', {}), tMeta = h('span', { class: 'sky-meta' });
  const vHead = h('div', { class: 'sky-head' }, vTitle, vMeta, h('div', { class: 'sky-when' }, dayIn, timeIn, nowBtn));
  const tHead = h('div', { class: 'sky-head' }, tTitle, tMeta);
  vedic.append(vHead);
  tropical.append(tHead);
  const body = (card, head, kids) => { while (head.nextSibling) head.nextSibling.remove(); card.append(...kids); };
  const draw = () => {
    const sky = S.sky;
    const live = S.skyAt == null;
    nowBtn.hidden = live;
    if (!sky) {
      vTitle.textContent = 'Vedic sky — now';
      tTitle.textContent = 'Tropical sky — now';
      body(vedic, vHead, [h('p', { class: 'md-note' }, 'Reading the sky…')]);
      body(tropical, tHead, [h('p', { class: 'md-note' }, 'Reading the sky…')]);
      return;
    }
    const ms = Date.parse(sky.at), d = new Date(ms);
    const when = live ? 'now' : `${skyDay.format(ms)}, ${d.getFullYear()}`;
    vTitle.textContent = `Vedic sky — ${when}`;
    tTitle.textContent = `Tropical sky — ${when}`;
    const at = skyClock.format(ms);
    vMeta.textContent = `Lahiri ${dms(sky.ayanamsa.deg)} · ${at}`;
    tMeta.textContent = at;
    vMeta.title = tMeta.title = live ? 'refreshed every minute' : 'the moment picked above';
    // the fields show the moment on screen, unless one is being typed in
    if (!pickTimer && document.activeElement !== dayIn) dayIn.value = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    if (!pickTimer && document.activeElement !== timeIn) timeIn.value = `${two(d.getHours())}:${two(d.getMinutes())}`;
    body(vedic, vHead, sky.vedic.map((r) => skyRow(r, 'v', sky, open, draw)));
    body(tropical, tHead, sky.tropical.map((r) => skyRow(r, 't', sky, open, draw)));
  };
  const load = async () => {
    const seq = (S.skySeq = (S.skySeq ?? 0) + 1);
    const at = S.skyAt;
    try {
      const sky = await api(at == null ? '/api/sky' : `/api/sky?at=${encodeURIComponent(new Date(at).toISOString())}`);
      if (seq === S.skySeq) { S.sky = sky; draw(); }   // a later pick (or poll) wins
    } catch { draw(); /* keep the last reading on screen; the fields snap back to it */ }
  };
  draw();      // the last reading paints at once; the fresh one replaces it
  load();
  clearInterval(S.skyTimer);
  S.skyTimer = setInterval(() => {
    if (!vedic.isConnected) { clearInterval(S.skyTimer); S.skyLoad = null; return; }
    if (S.skyAt == null) load();
  }, 60e3);
  S.skyLoad = () => { if (vedic.isConnected && S.skyAt == null) load(); };
  return [vedic, tropical];
}
// back from another app or a sleeping phone: re-read at once, not up to a minute later
document.addEventListener('visibilitychange', () => { if (!document.hidden) S.skyLoad?.(); });

// ————— home dashboard —————
async function showHome() {
  const main = $('#main');
  // keep the old dashboard up during the /api/dashboard fetch (a Section/Tag
  // filter change re-enters here with #main already full) — placeholder only on
  // a genuinely empty first load, so a scope change never collapses to one line.
  if (!main.firstChild) main.replaceChildren(h('p', { class: 'md-note' }, 'Loading the desk…'));
  let d;
  try { d = await api('/api/dashboard' + (S.dashScope ? `?${S.dashScope}` : '')); } catch (e) {
    if (!elsewhere()) main.replaceChildren(h('p', { class: 'warnnote' }, e.message));
    return;
  }
  if (elsewhere()) return;
  const tile = (n, label) => h('div', { class: 'tile' }, h('div', { class: 'tile-n' }, String(n)), h('div', { class: 'tile-l' }, label));
  // a row leads with its own mark — sign, graha, type or star — and the
  // bar takes that mark's color, so the column reads as one language
  const bar = (r, max, icon) => {
    const marks = icon ? [icon] : (r.signs ?? []).slice(0, 2).map((s) => ({ glyph: signGlyph(s), color: signColor(s), title: `${s} · ${signElement(s)}` }));
    const tint = marks.length === 1 ? marks[0].color : null;
    return h('div', { class: 'bar-row', title: r.signs?.length ? r.signs.map((s) => `${s} · ${signElement(s)}`).join(' · ') : '' },
      h('span', { class: 'bar-signs' }, marks.map((m) =>
        h('span', { style: `--pc:${m.color}`, title: m.title ?? '' }, m.glyph))),
      h('span', { class: 'bar-label' }, r.key),
      h('span', { class: 'bar-track' },
        h('span', { class: 'bar-fill', style: `width:${(r.count / max) * 100}%${tint ? `;background:${tint}` : ''}` })),
      h('span', { class: 'bar-n' }, String(r.count)));
  };
  const dist = (title, list, { top = 6, icon = null } = {}) => {
    const rows = (list ?? []).slice(0, top);
    if (!rows.length) return null;
    const max = Math.max(1, ...rows.map((r) => r.count));
    return h('div', { class: 'card' }, h('h3', {}, title), rows.map((r) => bar(r, max, icon?.(r))));
  };
  // — the marks —
  const iconSign = (r) => (r.signs?.[0]
    ? { glyph: signGlyph(r.signs[0]), color: signColor(r.signs[0]), title: `${r.signs[0]} · ${signElement(r.signs[0])}` }
    : null);
  const iconPlanet = (r) => {
    const b = r.key.toLowerCase().split(' ')[0];
    return PLANET_GLYPH[b] ? { glyph: PLANET_GLYPH[b], color: PLANET_COLOR[b], title: cap(b) } : null;
  };
  const HD_MARK = {
    Manifestor: ['▲', '#C0533F'], Generator: ['■', '#58864A'],
    'Manifesting Generator': ['◆', '#C9793B'], Projector: ['▽', '#4A7FB5'], Reflector: ['◇', '#8B6FC9'],
  };
  const iconHDType = (r) => (HD_MARK[r.key] ? { glyph: HD_MARK[r.key][0], color: HD_MARK[r.key][1], title: r.key } : null);
  const iconProfile = (r) => ({ glyph: '◐', color: 'var(--ink-3)', title: `profile ${r.key}` });
  const iconSignal = (r) => {
    const n = parseInt(r.key, 10) || 0;
    const shade = ['#B9B6AE', '#B6A98F', '#C79A3B', '#C9793B', '#C0533F', '#A8443B', '#8047BF'][Math.min(6, n)];
    return { glyph: n >= 5 ? '★' : n >= 3 ? '✦' : '✧', color: shade, title: `${n} of the six late-arc signals compute` };
  };

/**
 * Bulk export for whatever the dashboard filter currently has in view.
 * Two shapes, because archiving and pattern-hunting want opposite things:
 * an archive is every section per person, a research table is one ROW per
 * person — sixteen full atlases is ten thousand lines and buries the pattern.
 */
function bulkCard(scope, inView) {
  const qs = () => {
    const q = new URLSearchParams();
    if (scope.category) q.set('category', scope.category);
    if (scope.tag) q.set('tag', scope.tag);
    if (whereI.value.trim()) q.set('where', whereI.value.trim());
    return q;
  };
  const SECTION_OPTS = [
    ['vedic', 'Vedic'], ['dashas', 'Dasha timeline'], ['human-design', 'Human Design'],
    ['matrix', 'Matrix'], ['atlas', 'Everything'],
  ];
  const picked = new Set(store.get('cd-bulk-sections', ['vedic']));
  const secWrap = h('div', { class: 'varga-pick' });
  const drawSecs = () => secWrap.replaceChildren(...SECTION_OPTS.map(([k, label]) => h('button', {
    class: 'pill' + (picked.has(k) ? ' on' : ''),
    onclick: () => {
      // "Everything" is the whole intake pack — it subsumes the rest
      if (k === 'atlas') { picked.clear(); picked.add('atlas'); }
      else { picked.delete('atlas'); picked.has(k) && picked.size > 1 ? picked.delete(k) : picked.add(k); }
      store.set('cd-bulk-sections', [...picked]); drawSecs();
    },
  }, label)));
  drawSecs();

  const whereI = h('input', {
    type: 'text', placeholder: 'e.g. moon.nakshatra=Magha', autocomplete: 'off',
    value: store.get('cd-bulk-where', ''),
  });
  whereI.addEventListener('input', () => store.set('cd-bulk-where', whereI.value));

  const colsI = h('input', {
    type: 'text', autocomplete: 'off',
    placeholder: 'lagna.sign, moon.nakshatra, moon.pada, ak',
    value: store.get('cd-bulk-cols', ''),
  });
  colsI.addEventListener('input', () => store.set('cd-bulk-cols', colsI.value));

  const go = async (path, ext, extra) => {
    const q = qs();
    for (const [k, v] of Object.entries(extra ?? {})) if (v) q.set(k, v);
    try {
      const r = await fetch(`${path}?${q}`);
      if (!r.ok) { toast((await r.json().catch(() => ({}))).error ?? `export failed (${r.status})`); return; }
      const base = ['chart-desk', scope.category, scope.tag].filter(Boolean).join('-');
      downloadText(await r.text(), `${base}-${new Date().toISOString().slice(0, 10)}.${ext}`,
        ext === 'csv' ? 'text/csv' : 'text/markdown');
      toast('Saved');
    } catch (e) { toast(`Export failed: ${e.message}`); }
  };
  const openUrl = (path, extra) => {
    const q = qs();
    for (const [k, v] of Object.entries(extra ?? {})) if (v) q.set(k, v);
    window.open(`${path}?${q}`, '_blank');
  };
  const secList = () => [...picked].join(',');
  const colList = () => colsI.value.split(',').map((c) => c.trim()).filter(Boolean).join(',');

  // Two pages, one shown at a time — keeps the card compact enough for the
  // dashboard column. Segmented toggle switches between them; last pick sticks.
  const body = h('div');
  let mode = store.get('cd-bulk-mode', 'archive');
  const archivePage = () => h('div', {},
    h('p', { class: 'hint', style: 'margin:2px 0 8px' }, 'Full charts, one master file. Pick the layers:'),
    secWrap,
    h('div', { class: 'bulk-acts', style: 'margin-top:12px' },
      h('button', { class: 'btn sm', onclick: () => openUrl('/api/archive.md', { sections: secList() }) }, 'Open'),
      h('button', { class: 'btn sm primary', onclick: () => go('/api/archive.md', 'md', { sections: secList() }) }, 'Save .md')));
  const researchPage = () => h('div', {},
    h('p', { class: 'hint', style: 'margin:2px 0 8px' }, 'One row per person + a count of each value. Columns (blank = lagna, Moon, Sun, AK, Karakamsa):'),
    colsI,
    h('div', { class: 'bulk-acts', style: 'margin-top:12px' },
      h('button', { class: 'btn sm', onclick: () => openUrl('/api/research.md') }, 'Open table'),
      h('button', { class: 'btn sm', onclick: () => go('/api/research.md', 'md') }, 'Save .md'),
      h('button', { class: 'btn sm', onclick: () => go('/api/research.csv', 'csv') }, 'Save .csv')));
  const paint = () => body.replaceChildren(mode === 'research' ? researchPage() : archivePage());
  const seg = h('div', { class: 'seg' },
    ...[['archive', 'Archive'], ['research', 'Research']].map(([k, label]) => {
      const b = h('button', { class: mode === k ? 'on' : '', onclick: () => { mode = k; store.set('cd-bulk-mode', k); [...seg.children].forEach((c) => c.classList.toggle('on', c === b)); paint(); } }, label);
      return b;
    }));
  paint();

  return h('div', { class: 'card bulk-compact' },
    h('div', { class: 'bulk-head' },
      h('h3', { style: 'margin:0' }, 'Export this group'),
      h('span', { class: 'scope-count' }, `${inView} in view`)),
    h('div', { style: 'margin:8px 0 12px' }, seg),
    h('label', { class: 'bulk-lbl', style: 'display:block;margin-bottom:4px' }, 'Narrow by placement (optional)'),
    whereI,
    h('p', { class: 'hint', style: 'margin:4px 0 12px' }, 'field=value — moon.nakshatra=Magha · moon.lord=Ketu · d9.venus.sign=Pisces. Applies to both.'),
    body,
  );
}

// scope filter — two compact selects that compose (section AND tag),
  // so a growing tag list never turns into a wall of chips
  const sc = d.scope;
  const setScope = (category, tag) => {
    const q = new URLSearchParams();
    if (category) q.set('category', category);
    if (tag) q.set('tag', tag);
    S.dashScope = q.toString() || null;
    showHome();
  };
  const secSel = h('select', {},
    h('option', { value: '', ...(sc.category ? {} : { selected: '' }) }, `All sections · ${sc.of}`),
    ...d.totals.byCategory.filter((c) => c.count).map((c) =>
      h('option', { value: c.key, ...(sc.category === c.key ? { selected: '' } : {}) }, `${c.label} · ${c.count}`)));
  secSel.addEventListener('change', () => setScope(secSel.value, sc.tag));
  const tagSel = h('select', {},
    h('option', { value: '', ...(sc.tag ? {} : { selected: '' }) }, 'All tags'),
    ...(d.totals.tags ?? []).map((t) =>
      h('option', { value: t.key, ...(sc.tag === t.key ? { selected: '' } : {}) }, `${t.key} · ${t.count}`)));
  tagSel.addEventListener('change', () => setScope(sc.category, tagSel.value));
  const filterRow = h('div', { class: 'scope-bar' },
    h('label', { class: 'scope-field' }, h('span', {}, 'Section'), secSel),
    h('label', { class: 'scope-field' }, h('span', {}, 'Tag'), tagSel),
    (sc.category || sc.tag) ? h('button', { class: 'btn sm', onclick: () => setScope(null, null) }, 'Clear') : null,
    h('span', { class: 'scope-count' },
      sc.category || sc.tag ? `${d.totals.profiles} of ${sc.of} in view` : `${sc.of} people`),
  );

  const D = d.distributions;
  main.replaceChildren(
    h('div', { class: 'dash-head' },
      h('div', {},
        h('h2', { style: 'margin:0' }, 'Chart Desk'),
        h('p', { class: 'md-note', style: 'margin:4px 0 0' }, 'The local chart engine — everything computes on this computer.')),
      h('div', { style: 'display:flex;gap:10px' },
        h('button', { class: 'btn primary', onclick: () => personModal() }, '+ New person'),
        h('button', { class: 'btn', onclick: () => castModal() }, 'Quick cast')),
    ),
    filterRow,
    h('div', { class: 'tiles' },
      tile(d.totals.profiles, sc.category || sc.tag ? 'in view' : 'people'),
      ...(sc.category || sc.tag ? [] : d.totals.byCategory.filter((c) => c.count).map((c) => tile(c.count, c.label.toLowerCase()))),
      d.totals.timeUnknown ? tile(d.totals.timeUnknown, 'noon casts') : null,
    ),
    h('div', { class: 'grid2 grid-even dash-cols' },
      h('div', {},
        h('div', { class: 'card' }, h('h3', {}, 'Recently added'),
          h('div', { class: 'recent-row' }, d.recent.map((p) => h('button', {
            class: 'recent-chip', onclick: () => { location.hash = `#/p/${p.slug}/vedic`; },
          }, avatarSVG(p, 30), h('span', {}, p.name)))),
        ),
        d.birthdays?.length ? h('div', { class: 'card' }, h('h3', {}, 'Next birthdays'),
          h('table', { class: 'data' },
            d.birthdays.map((b) => h('tr', {},
              h('td', { class: 'num' }, dt(b.date)),
              h('td', {}, h('a', { href: `#/p/${b.slug}/vedic` }, b.name)),
              h('td', { class: 'num dim' }, `turns ${b.turns}`),
              h('td', { class: 'num dim' }, b.inDays === 0 ? 'today' : `in ${b.inDays}d`)))),
        ) : null,
        h('div', { class: 'card' }, h('h3', {}, 'Upcoming period changes (12 months)'),
          d.upcomingTransitions.length
            ? h('table', { class: 'data' },
                d.upcomingTransitions.map((t) => h('tr', {},
                  h('td', { class: 'num' }, dt(t.date)),
                  h('td', {}, h('a', { href: `#/p/${t.slug}/dashas` }, t.name)),
                  h('td', { class: 'num' }, t.kind),
                  h('td', {}, `→ ${t.to}`))))
            : h('p', { class: 'md-note' }, 'nothing shifts in the next year'),
        ),
        // export lives here, filling the left column below the tables
        bulkCard(sc, d.totals.profiles),
      ),
      // the live sky heads this column (and the whole page on a phone),
      // then every distribution stacked below it
      h('div', {},
        ...skyCards(),
        dist('Lagna signs', D.lagnaSigns, { icon: iconSign }),
        dist('Moon signs', D.moonSigns, { icon: iconSign }),
        dist('Moon nakshatras', D.moonNakshatras, { icon: iconSign }),
        dist('Element balance (by Moon)', D.moonElements, { top: 4 }),
        dist('Moon purushartha — the life-aim register', D.moonPurushartha, { top: 4, icon: iconSign }),
        dist('Ketu nakshatras — the south node', D.ketuNakshatras, { icon: iconSign }),
        dist('Chara dasha — the sign running now', D.charaSigns, { icon: iconSign }),
        dist('Running mahadashas', D.runningMD, { top: 9, icon: iconPlanet }),
        dist('Human Design types', D.hdTypes, { top: 5, icon: iconHDType }),
        dist('Human Design profiles', D.hdProfiles, { icon: iconProfile }),
        dist('Vargottama planets (D1 = D9)', D.vargottama, { icon: iconPlanet }),
        dist('Exalted · debilitated', D.dignities, { icon: iconPlanet }),
        dist('Late-arc signals firing', D.lateArcSignals, { top: 7, icon: iconSignal }),
      ),
    ),
    h('p', { style: 'margin-top:8px' },
      h('a', { href: '/llms.txt', target: '_blank', rel: 'noopener', class: 'mono', style: 'font-size:12px' }, '/llms.txt — the API, for agents'),
      h('span', { class: 'md-note', style: 'font-size:12px' }, ' · opens in your browser')),
  );
}

// ————— profile view —————
async function showProfile(slug) {
  const main = $('#main');
  const p = S.profiles.find((x) => x.slug === slug) ?? await api(`/api/profiles/${slug}`).catch(() => null);
  if (!p) { showHome(); return; }
  const fresh = S.forceFresh === slug;

  // FAST PATH — a tab switch on the profile already on screen. Re-render ONLY the
  // pane and re-flag the active tab; leave head + tabs mounted. This is what kills
  // the flash for good: the whole #main is no longer torn down and rebuilt every
  // tab click (a full-subtree replace the WKWebView repainted black), and there is
  // no await and no placeholder — just the pane's own content swapping in place.
  if (!fresh && S.mountedSlug === slug && S.cast && S.castSlug === slug
      && S.paneEl && S.paneEl.isConnected && S.tabsEl && S.tabsEl.isConnected) {
    S.forceFresh = null;
    syncTabBar(S.tabsEl);
    scrollTabIntoView(S.tabsEl);
    renderTab(S.paneEl, p, S.cast);
    return;
  }
  S.forceFresh = null;
  // A tab switch re-enters showProfile with the same slug and the chart already
  // in hand (S.cast). Reuse it: no refetch, and — crucially — no 'Casting…'
  // teardown, so the tall profile view is never collapsed to one line (which let
  // the WKWebView's black backing flash through). Only cast for a new profile or
  // a forced ↻ recast, and keep whatever is on screen while we do (show the
  // placeholder only when there is nothing to keep).
  let cast = S.cast;
  if (!(cast && S.castSlug === slug && !fresh)) {
    if (!main.firstChild) main.replaceChildren(h('p', { class: 'md-note' }, 'Casting…'));
    try { cast = await api(`/api/profiles/${slug}/chart${fresh ? '?fresh=1' : ''}`); } catch (e) {
      if (!elsewhere()) main.replaceChildren(h('p', { class: 'warnnote' }, `Cast failed: ${e.message}`));
      return;
    }
    if (elsewhere()) return;
    S.cast = cast;
    S.castSlug = slug;
    if (fresh) toast(`Recast · ${new Date().toTimeString().slice(0, 5)} — running periods updated`);
  }

  const b = p.birth;
  const head = h('div', {},
    h('div', { class: 'profile-head' },
      avatarSVG(p, 46),
      h('div', { style: 'flex:1;min-width:200px' },
        h('h2', {}, p.name),
        h('p', { class: 'birthline' },
          `${b.date}${b.timeUnknown ? ' · time unknown (noon cast)' : ' · ' + b.time} · ${b.place ?? b.lat + ', ' + b.lon} · ${b.tz}`),
      ),
      h('span', { class: 'head-chips' }, headChips(p)),
      h('button', {
        class: 'btn sm', title: 'Recast now — updates the running dasha pointers in every view and export',
        onclick: () => { S.forceFresh = p.slug; showProfile(p.slug); },
      }, '↻'),
      h('button', { class: 'btn sm', onclick: () => personModal(p) }, 'Edit'),
    ),
    cast.meta.caveats.length ? h('p', { class: 'warnnote' }, '⚠ ' + cast.meta.caveats.join(' · ')) : null,
  );

  const tabs = tabBar(slug);
  const pane = h('div', { class: 'pane' });
  main.replaceChildren(head, tabs, pane);
  S.mountedSlug = slug; S.paneEl = pane; S.tabsEl = tabs;   // so a tab switch can swap the pane only
  scrollTabIntoView(tabs);
  renderTab(pane, p, cast);
}

// The tabs in two rows: the systems on top, and under Vedic and Compatibility the pages inside them
// (the all-vargas table is the last pill on the Charts page). Compatibility and
// Export sit apart on the right. Routes stay one key per page (#/p/<slug>/<tab>),
// so every old link still lands.
const TAB_GROUPS = [
  { key: 'vedic', label: 'Vedic', tabs: [['vedic', 'Charts'], ['dashas', 'Dashas'], ['year', 'Year'], ['transits', 'Transits']] },
  { key: 'tropical', label: 'Tropical', tabs: [['tropical']] },
  { key: 'hd', label: 'Human Design', tabs: [['hd']] },
  { key: 'matrix', label: 'Matrix', tabs: [['matrix']] },
  { key: 'journal', label: 'Journal', tabs: [['journal']] },
  { key: 'compat', label: 'Compatibility', tabs: [['compat', 'Ashtakoota'], ['compat-charts', 'Each other’s charts'], ['compat-date', 'On a date']], apart: true },
  { key: 'export', label: 'Export', tabs: [['export']] },
];
const groupOf = (tab) => TAB_GROUPS.find((g) => g.tabs.some(([k]) => k === tab)) ?? TAB_GROUPS[0];
const lastInGroup = {};   // the page last open in each group, so a group click goes back to it

function tabBar(slug) {
  const go = (k) => { S.tab = k; location.hash = `#/p/${slug}/${k}`; };
  const bar = h('div', { class: 'tabbar' },
    h('div', { class: 'tabs' }, TAB_GROUPS.map((g) => h('button', {
      class: g.apart ? 'apart' : '', 'data-group': g.key,
      onclick: () => go(lastInGroup[g.key] ?? g.tabs[0][0]),
    }, g.label))),
    TAB_GROUPS.filter((g) => g.tabs.length > 1).map((g) => h('div', { class: 'subtabs', 'data-for': g.key },
      g.tabs.map(([k, label]) => h('button', { 'data-tab': k, onclick: () => go(k) }, label)))));
  bar.querySelectorAll('.tabs, .subtabs').forEach((row) => row.addEventListener('scroll', () => edgeFade(row), { passive: true }));
  syncTabBar(bar);
  return bar;
}

const edgeFade = (row) => row.classList.toggle('more', row.scrollLeft + row.clientWidth < row.scrollWidth - 1);

// flag the open group and page, and show only that group's row of pages
function syncTabBar(bar) {
  const g = groupOf(S.tab);
  if (g.tabs.some(([k]) => k === S.tab)) lastInGroup[g.key] = S.tab;
  bar.querySelectorAll('[data-group]').forEach((b) => b.classList.toggle('on', b.dataset.group === g.key));
  bar.querySelectorAll('.subtabs').forEach((row) => { row.hidden = row.dataset.for !== g.key; });
  bar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
}

// Keep the active tab in view — each row scrolls sideways on a phone. Measured
// from rects, not offsetLeft (the rows are statically positioned, so offsetLeft
// is relative to the page, not the scroll box).
function scrollTabIntoView(bar) {
  requestAnimationFrame(() => {
    bar.querySelectorAll('.tabs, .subtabs:not([hidden])').forEach((row) => {
      const on = row.querySelector('button.on');
      if (on && row.scrollWidth > row.clientWidth) {
        const a = on.getBoundingClientRect(); const b = row.getBoundingClientRect();
        row.scrollLeft += (a.left - b.left) - (b.width - a.width) / 2;
      }
      edgeFade(row);
    });
  });
}

function renderTab(pane, p, cast) {
  const t = S.tab;
  if (t === 'vedic') return tabVedic(pane, p, cast);
  if (t === 'dashas') return tabDashas(pane, cast);
  if (t === 'year') return tabYear(pane, p);
  if (t === 'transits') return tabTransits(pane, p);
  if (t === 'compat') return tabCompat(pane, p, 'match');
  if (t === 'compat-charts') return tabCompat(pane, p, 'charts');
  if (t === 'compat-date') return tabCompat(pane, p, 'date');
  if (t === 'tropical') return tabTropical(pane, p, cast);
  if (t === 'hd') return tabHD(pane, p, cast);
  if (t === 'matrix') return tabMatrix(pane, p, cast);
  if (t === 'journal') return tabJournal(pane, p);
  if (t === 'export') return tabExport(pane, p);
}

// ————— VEDIC (varga-driven) —————
const VARGA_NOTES = {
  D1: 'rasi — the birth sky', D2: 'hora — wealth', D3: 'drekkana — siblings, courage',
  D4: 'chaturthamsha — home, property, fortune', D5: 'panchamsha — authority, power',
  D6: 'shashthamsha — health, debts', D7: 'saptamsha — children',
  D8: 'ashtamsha — longevity, obstacles', D9: 'navamsha — the soul chart, marriage',
  D10: 'dashamsha — career', D11: 'rudramsha — gains, dissolution',
  D12: 'dwadashamsha — parents, ancestry', D16: 'shodashamsha — vehicles, comforts',
  D20: 'vimshamsha — worship, practice', D24: 'siddhamsha — learning, knowledge',
  D27: 'bhamsha — strengths, the body subtle', D30: 'trimshamsha — challenges',
  D40: 'khavedamsha — maternal line', D45: 'akshavedamsha — paternal line',
  D60: 'shashtiamsha — the karmic root', D81: 'nav-navamsha — the fine grain of the D9',
  D108: 'ashtottaramsha — the fine grain of destiny', D144: 'dwadash-dwadashamsha — the ancestral deep line',
};

function tabVedic(pane, p, cast) {
  const timeUnknown = cast.meta.timeUnknown;
  // the view sticks: the D-chart and North/South both survive a switch
  // to another person or another tab, so charts stay comparable
  const available = Object.keys(cast.vedic.vargas);
  const savedVarga = store.get('cd-varga', 1);
  let vargaN = savedVarga === 'all' ? 'all' : Number(savedVarga);   // 'all' = the all-vargas table
  if (vargaN !== 'all' && !available.includes(`D${vargaN}`)) vargaN = 1;

  const pillsWrap = h('div', { class: 'pills' });
  const noteEl = h('p', { class: 'varga-note' });
  const chartBody = h('div');
  const chartHead = h('div', { class: 'card-toolbar' });
  const glance = h('div', { class: 'card' });
  const tablesWrap = h('div');

  const pills = () => {
    const pick = (n) => { vargaN = n; store.set('cd-varga', n); pills(); draw(); };
    pillsWrap.replaceChildren(
      ...available.map((dn) => h('button', {
        class: 'pill' + (Number(dn.slice(1)) === vargaN ? ' on' : ''),
        onclick: () => pick(Number(dn.slice(1))),
      }, dn)),
      h('button', { class: 'pill' + (vargaN === 'all' ? ' on' : ''), onclick: () => pick('all') }, 'All vargas'));
  };

  let drawSeq = 0;   // a slow chart fetch must not land on top of a later pick
  async function draw() {
    const seq = ++drawSeq;
    const all = vargaN === 'all';
    chartGrid.style.display = all ? 'none' : '';
    if (all) {
      noteEl.textContent = 'All vargas · the sign of every body in every chart';
      tabVargas(tablesWrap, p, cast);
      return;
    }
    noteEl.textContent = `D${vargaN} · ${VARGA_NOTES[`D${vargaN}`] ?? ''}`;

    // — chart card —
    const style = store.get('cd-chart-style', 'north');
    const svgUrl = `/api/profiles/${p.slug}/chart.svg?style=${style}&varga=${vargaN}`;
    const base = `${p.slug}-d${vargaN}-${style}`;
    const styleSeg = h('div', { class: 'seg' },
      ['north', 'south'].map((s) => h('button', {
        class: s === store.get('cd-chart-style', 'north') ? 'on' : '',
        onclick: () => { store.set('cd-chart-style', s); draw(); },
      }, s === 'north' ? 'North ◇' : 'South ▦')));
    chartHead.replaceChildren(
      h('h3', { style: 'margin:0' }, `Chart · D${vargaN}`),
      h('span', { style: 'display:inline-flex;gap:8px;align-items:center' },
        styleSeg, pngButtons(() => chartBody.querySelector('svg'), base)));
    const svg = await api(svgUrl);
    if (seq !== drawSeq) return;
    chartBody.innerHTML = svg;
    zoomable(chartBody);
    const legend = style === 'south'
      ? 'fixed signs · the corner diagonal + “La” marks the lagna (ascendant) of this chart'
      : 'fixed houses · the small numbers are the signs (1 = Aries … 12 = Pisces)';
    chartBody.append(h('p', { class: 'legend' }, legend));

    // — tables —
    const vc = vargaN === 1 ? null : await api(`/api/profiles/${p.slug}/varga?n=${vargaN}`);
    if (seq !== drawSeq) return;
    const rows = [];
    if (vargaN === 1) {
      const nk = cast.nakshatras;
      rows.push(['Ascendant', cast.vedic.ascendant.signName, dms(cast.vedic.ascendant.degInSign), nk.asc.name, nk.asc.pada, timeUnknown ? '—' : 1, '']);
      const order = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu', 'uranus', 'neptune', 'pluto'];
      for (const k of order) {
        const x = k === 'rahu' ? cast.vedic.nodes.rahu : k === 'ketu' ? cast.vedic.nodes.ketu : cast.vedic.planets.find((b) => b.body === k);
        rows.push([PLANET_LABELS[k], x.signName, dms(x.degInSign), nk[k].name, nk[k].pada, timeUnknown ? '—' : x.house, x.retro ? '℞' : '']);
      }
    } else {
      rows.push(['Ascendant', vc.ascendant.signName, dms(vc.ascendant.degInSign), vc.ascendant.nakshatra?.name ?? '—', vc.ascendant.nakshatra?.pada ?? '—', 1, '']);
      for (const x of vc.bodies) {
        rows.push([PLANET_LABELS[x.body], x.signName, dms(x.degInSign), x.nakshatra.name, x.nakshatra.pada, x.house, x.retro ? '℞' : '']);
      }
    }
    const asp = vargaN === 1 ? cast.vedic.aspects : vc.aspects;
    // Native replaceChildren() stringifies a null argument into a "null" text
    // node (unlike h(), which filters them). The trailing D1-only card is null on
    // every other varga — that was the stray "null" under the aspects table.
    tablesWrap.replaceChildren(...[
      h('div', { class: 'card scroll-x' }, h('h3', {}, `Positions · D${vargaN}`),
        h('table', { class: 'data' },
          h('tr', {}, ['Body', 'Sign', 'Degree', 'Nakshatra', 'P', 'House', 'R'].map((c) => h('th', {}, c))),
          rows.map((r) => h('tr', {}, r.map((cell, i) => h('td', { class: i === 2 || i === 4 || i === 5 ? 'num' : '' }, String(cell))))),
        ),
        vargaN !== 1 ? h('p', { class: 'legend' }, 'In a divisional chart the degree is the position within the varga’s own sign; mansions read from the varga longitude. Retrograde flags are natal.') : null,
        timeUnknown && vargaN !== 1 ? h('p', { class: 'warnnote' }, '⚠ Noon cast — hour-sensitive.') : null,
      ),
      aspectsCard(asp, `Aspects · D${vargaN}`),
      vargaN === 1 ? h('div', { class: 'grid2' }, panchangaCard(cast), karakasCard(cast)) : null,
    ].filter(Boolean));
  }

  pills();
  const chartGrid = h('div', { class: 'grid2' },
    h('div', { class: 'card' }, chartHead, chartBody),
    glanceCard(glance, cast, timeUnknown),
  );
  pane.replaceChildren(
    h('div', { class: 'vedic-top' }, pillsWrap),
    noteEl,
    chartGrid,
    tablesWrap,
  );
  draw();
}

function aspectsCard(asp, title) {
  if (!asp) return null;
  const row = (a) => h('tr', {},
    h('td', {}, PLANET_LABELS[a.a] ?? cap(a.a)),
    h('td', { class: 'mono asp-type' }, a.type),
    h('td', {}, PLANET_LABELS[a.b] ?? cap(a.b)),
    h('td', { class: 'num' + (a.orb < 1 ? ' tight' : '') }, dms(a.orb)),
    h('td', { class: 'mono dim' }, a.applying ? 'applying' : 'separating'));
  return h('div', { class: 'card scroll-x' }, h('h3', {}, title),
    h('table', { class: 'data' },
      h('tr', {}, ['', 'Main', '', 'Orb', 'Phase'].map((c) => h('th', {}, c))),
      (asp.main ?? []).map(row),
      (asp.other ?? []).length ? h('tr', {}, h('td', { colspan: '5', class: 'mono dim', style: 'padding-top:10px' }, 'OTHER — ANGLES + NODES')) : null,
      (asp.other ?? []).map(row),
    ));
}

function glanceCard(el, cast, timeUnknown) {
  const vc = cast.vedic, nk = cast.nakshatras;
  const moon = vc.planets.find((x) => x.body === 'moon');
  const yg = vc.yogi;
  const arudhaLine = timeUnknown ? null :
    Array.from({ length: 12 }, (_, i) => vc.arudhas[`A${i + 1}`])
      .map((a, i) => `${i === 0 ? 'AL' : i === 11 ? 'UL' : 'A' + (i + 1)} ${a.signName.slice(0, 3)}`).join(' · ');
  const now = new Date();
  const curMD = vc.dashas.find((m) => now >= new Date(m.start) && now < new Date(m.end));
  const curAD = curMD?.antardashas.find((a) => now >= new Date(a.start) && now < new Date(a.end));
  const strip = h('div', { class: 'dasha-strip' }, vc.dashas.map((m) => {
    const cur = m === curMD;
    return h('span', { class: 'ds-cell' + (cur ? ' on' : ''), style: `flex:${m.years}` }, `${m.lord.slice(0, 2)}${cur ? '·' + Math.round(m.years) : ''}`);
  }));
  el.replaceChildren(
    // Always say which chart this describes. It is built once from the RASI and
    // never redrawn when the varga pills change, so with D9 selected it sat
    // directly under a "Chart · D9" heading showing a D1 lagna — and on a phone
    // the two stack. An unlabelled card that disagrees with the table beside it
    // is how you say a wrong thing out loud.
    h('h3', {}, 'At a glance ', h('span', { class: 'glance-varga' }, 'D1 · rasi')),
    h('dl', { class: 'kv' },
      timeUnknown ? null : [h('dt', {}, 'Lagna'), h('dd', {}, `${vc.ascendant.signName} ${dms(vc.ascendant.degInSign)} · ${nk.asc.name} p${nk.asc.pada}`)],
      [h('dt', {}, 'Moon'), h('dd', {}, `${moon.signName} ${dms(moon.degInSign)} · ${nk.moon.name} p${nk.moon.pada}`)],
      [h('dt', {}, 'Ayanamsa'), h('dd', {}, `${cast.meta.ayanamsa.name} · ${dms(cast.meta.ayanamsa.deg)}`)],
      [h('dt', {}, 'Houses'), h('dd', {}, 'Whole-sign')],
      [h('dt', {}, 'Yogi'), h('dd', {}, `${yg.point.signName} ${dms(yg.point.degInSign)} (${yg.point.nakshatra.name}) · ${yg.planet} · sahayogi ${yg.duplicate}`)],
      [h('dt', {}, 'Avayogi'), h('dd', {}, `${yg.avayogi.point.signName} ${dms(yg.avayogi.point.degInSign)} (${yg.avayogi.point.nakshatra.name}) · ${yg.avayogi.planet}`)],
      arudhaLine ? [h('dt', {}, 'Arudhas'), h('dd', { class: 'small' }, arudhaLine)] : null,
      (() => {
        const st = cast.jaimini?.strength;
        if (!st) return null;
        const vg = st.bodies.filter((b) => b.vargottama).map((b) => cap(b.body));
        if (st.ascVargottama) vg.unshift('Lagna');
        const notable = st.bodies
          .filter((b) => ['exalted', 'debilitated', 'mulatrikona'].includes(b.dignity.state) || b.combust?.is)
          .map((b) => `${cap(b.body)} ${b.dignity.state !== 'node' && b.dignity.state !== 'friend' && b.dignity.state !== 'neutral' && b.dignity.state !== 'enemy' && b.dignity.state !== 'own' ? b.dignity.state : ''}${b.combust?.is ? ' combust' : ''}`.trim());
        return [
          [h('dt', {}, 'Vargottama'), h('dd', {}, vg.join(', ') || 'none')],
          notable.length ? [h('dt', {}, 'Notable'), h('dd', {}, notable.join(' · '))] : null,
        ];
      })(),
    ),
    h('h3', { style: 'margin-top:14px' }, 'Vimshottari'),
    strip,
    h('p', { class: 'md-note', style: 'margin:8px 0 0' },
      curMD ? `Current · ${curMD.lord} mahadasha${curAD ? ` · ${curAD.lord} antardasha · until ${dt(curAD.end)}` : ''}` : '—'),
  );
  return el;
}

function panchangaCard(cast) {
  const pan = cast.panchanga, nk = cast.nakshatras;
  const rows = [];
  if (pan.vara) rows.push(['Vara', `${pan.vara.name} (${pan.vara.lord})`]);
  rows.push(['Tithi', `${pan.tithi.label} — ${pan.tithi.lord}, ${pan.tithi.percentLeft.toFixed(1)}% left`]);
  rows.push(['Nakshatra', `${nk.moon.name} p${nk.moon.pada} — ${nk.moon.lord}`]);
  rows.push(['Yoga', `${pan.yoga.name} — ${pan.yoga.lord}`]);
  rows.push(['Karana', `${pan.karana.name} — ${pan.karana.deity}`]);
  if (pan.hora) rows.push(['Hora', `${pan.hora.lord} (hour ${pan.hora.index}; ☀ ${pan.hora.sunrise}–${pan.hora.sunset})`]);
  return h('div', { class: 'card' }, h('h3', {}, 'Panchanga'),
    h('dl', { class: 'kv' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
}

function karakasCard(cast) {
  const vc = cast.vedic;
  if (cast.meta.timeUnknown) return h('div', { class: 'card' }, h('h3', {}, 'Karakas'), h('p', { class: 'md-note' }, 'Chara karakas need degrees only — but arudhas need the hour.'));
  return h('div', { class: 'card' }, h('h3', {}, 'Karakas · Arudhas'),
    h('dl', { class: 'kv' },
      [h('dt', {}, 'Chara karakas'), h('dd', { class: 'small' }, vc.karakas.ranked.map((r) => `${r.karaka} ${cap(r.body)} ${dms(r.degInSign)}`).join(' · '))],
      [h('dt', {}, 'Karakamsa'), h('dd', {}, vc.karakamsa.signName)],
      [h('dt', {}, 'AL'), h('dd', {}, `${vc.arudhas.AL.signName} (H${vc.arudhas.AL.houseFromLagna})`)],
      [h('dt', {}, 'UL'), h('dd', {}, `${vc.arudhas.UL.signName} (H${vc.arudhas.UL.houseFromLagna}) · 2nd: ${vc.upapada.second.signName}`)],
    ));
}

// ————— VARGAS (the overview grid) —————
function tabVargas(pane, p, cast) {
  const vc = cast.vedic;
  const names = Object.keys(vc.vargas);
  const KEYS = ['asc', 'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];
  pane.replaceChildren(h('div', {},
    h('div', { class: 'card scroll-x' }, h('h3', {}, 'All vargas — signs'),
      h('table', { class: 'data' },
        h('tr', {}, ['Chart', ...KEYS.map((k) => k === 'asc' ? 'AS' : PLANET_LABELS[k].slice(0, 2).toUpperCase())].map((c) => h('th', {}, c))),
        names.map((dn) => h('tr', {},
          h('td', { class: 'mono' }, dn),
          KEYS.map((k) => h('td', {}, vc.vargas[dn][k].signName.slice(0, 3))),
        )),
      ),
      h('p', { class: 'legend' }, 'Every chart the engine computes. Pick one in the row above for its full chart, positions and aspects.'),
    ),
    cast.meta.timeUnknown ? h('p', { class: 'warnnote' }, '⚠ Noon cast — every varga is hour-sensitive; treat as unreliable.') : null,
  ));
}

// ————— DASHAS (MD → AD → PD, current period unrolled) —————
const DASHA_SEQ = [['Ketu', 7], ['Venus', 20], ['Sun', 6], ['Moon', 10], ['Mars', 7], ['Rahu', 18], ['Jupiter', 16], ['Saturn', 19], ['Mercury', 17]];
// sub-periods at every level share one rule: the 120-year cycle scaled
// into the parent span, entered at the parent's lord — see children()
// inside tabDashas.

function tabDashas(pane, cast) {
  const vc = cast.vedic;
  const now = Date.now();
  // — the explorable vimshottari tree: MD → AD → PD → sookshma, any
  // period expandable (past and future alike), the running chain open —
  const LEVEL_NAME = ['mahadasha', 'antardasha', 'pratyantardasha', 'sookshma'];
  const children = (node, depth) => {
    if (depth === 1 && node.antardashas) { // engine-authoritative AD dates
      return node.antardashas.map((a) => ({ lord: a.lord, start: +new Date(a.start), end: +new Date(a.end) }));
    }
    const i0 = DASHA_SEQ.findIndex(([l]) => l === node.lord);
    const span = node.end - node.start;
    let t = node.start;
    return DASHA_SEQ.map((_, j) => {
      const [l, years] = DASHA_SEQ[(i0 + j) % 9];
      const w = span * (years / 120);
      const c = { lord: l, start: t, end: t + w };
      t += w;
      return c;
    });
  };
  const fmtSpan = (ms) => {
    const d = ms / 86400e3;
    if (d >= 365) return (d / 365.25).toFixed(1) + 'y';
    if (d >= 45) return Math.round(d / 30.44) + 'mo';
    return Math.round(d) + 'd';
  };
  // the native's age when a period BEGINS — turns the clock into a life story.
  // Vimshottari's first mahadasha nominally starts before birth (the balance is
  // its remaining portion), so anything at or before birth reads "birth".
  const birthMs = +new Date(cast.meta.utc);
  const fmtAge = (ts) => {
    const ms = ts - birthMs;
    if (ms <= 0) return 'birth';
    const days = ms / 86400e3;
    const y = Math.floor(days / 365.25);
    const mo = Math.floor((days - y * 365.25) / 30.4375);
    if (y === 0) return mo === 0 ? '0' : `${mo}mo`;
    return mo === 0 ? `${y}y` : `${y}y ${mo}mo`;
  };
  const open = new Set(store.get('cd-dasha-open', []));
  // the running chain starts open
  {
    let level = vc.dashas.map((m) => ({ lord: m.lord, start: +new Date(m.start), end: +new Date(m.end), antardashas: m.antardashas }));
    let key = '';
    for (let depth = 1; depth <= 3; depth++) {
      const cur = level.find((n) => now >= n.start && now < n.end);
      if (!cur) break;
      key = key ? `${key}/${cur.lord}` : cur.lord;
      open.add(key);
      level = children(cur, depth);
    }
  }
  const table = h('table', { class: 'data' });
  const redraw = () => {
    store.set('cd-dasha-open', [...open]);
    const rows = [h('tr', {}, ['Period', 'Age', 'Span', 'Start', 'End'].map((c) => h('th', {}, c)))];
    const walk = (node, depth, key, chain) => {
      // Vimshottari's first mahadasha (and its early sub-periods) nominally begin
      // BEFORE birth — you only live the balance. Never show a date before the
      // native existed: drop anything that ends before birth, and clamp a
      // straddling period's start to the birth instant.
      if (node.end <= birthMs) return;
      const start = Math.max(node.start, birthMs);
      const cur = now >= start && now < node.end;
      const isOpen = open.has(key);
      const expandable = depth < 4;
      rows.push(h('tr', {
        class: cur ? 'hl' : '',
        style: expandable ? 'cursor:pointer' : '',
        onclick: expandable ? () => { isOpen ? open.delete(key) : open.add(key); redraw(); } : null,
      },
        h('td', { style: `padding-left:${8 + (depth - 1) * 18}px` },
          expandable ? h('span', { class: 'chev', style: 'display:inline-block;width:12px;color:var(--ink-3);font-size:9px' }, isOpen ? '▾' : '▸') : h('span', { style: 'display:inline-block;width:12px' }),
          `${chain}${cur ? ' ●' : ''}`,
          depth > 1 ? h('span', { class: 'dim', style: 'margin-left:7px;font-size:10px' }, LEVEL_NAME[depth - 1]) : null),
        h('td', { class: 'num' + (cur ? '' : ' dim') }, fmtAge(start)),
        h('td', { class: 'num' }, fmtSpan(node.end - start)),
        h('td', { class: 'num' }, dt(start)),
        h('td', { class: 'num' }, dt(node.end)),
      ));
      if (isOpen && expandable) {
        for (const c of children(node, depth)) walk(c, depth + 1, `${key}/${c.lord}`, `${chain} / ${c.lord}`.split(' / ').slice(-2).join(' / '));
      }
    };
    for (const m of vc.dashas) {
      walk({ lord: m.lord, start: +new Date(m.start), end: +new Date(m.end), antardashas: m.antardashas }, 1, m.lord, m.lord);
    }
    table.replaceChildren(...rows);
  };
  redraw();
  // — Chara Dasha (K.N. Rao) beside the vimshottari —
  const cd = cast.jaimini?.charaDasha;
  let charaCard = null;
  if (cd && !cd.note) {
    const curM = cd.current ? cd.majors.find((m) => m.signName === cd.current.major.signName) : null;
    charaCard = h('div', { class: 'card', style: 'max-width:760px' },
      h('h3', {}, `Chara Dasha (K.N. Rao standard) — ${cd.direction}`),
      h('p', { class: 'md-note', style: 'margin:0 0 8px' }, 'Sign periods, integer years from birth, −1 deductions, no exalt/debil adjustment (K.N. Rao standard).'),
      h('table', { class: 'data' },
        h('tr', {}, ['Sign', 'Years', 'Start', 'End', ''].map((c) => h('th', {}, c))),
        cd.majors.map((m) => {
          const cur = cd.current && m.signName === cd.current.major.signName;
          return h('tr', { class: cur ? 'hl' : '' },
            h('td', {}, `${m.signName}${cur ? ' ●' : ''}`),
            h('td', { class: 'num' }, String(m.years)),
            h('td', { class: 'num' }, dt(m.start)),
            h('td', { class: 'num' }, dt(m.end)),
            h('td', { class: 'dim' }, m.alternative ? `counted to ${cap(m.lord)} · ${cap(m.alternative.lord)} would give ${m.alternative.years}y` : ''));
        })),
      curM ? h('div', { style: 'margin-top:10px' },
        h('p', { class: 'md-note', style: 'margin:0 0 5px' }, `Sub-periods of the running ${curM.signName} major${cd.current.sub ? ` — now in ${cd.current.sub.signName}` : ''}:`),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:5px' },
          curM.subs.map((s) => {
            const curS = cd.current.sub && s.signName === cd.current.sub.signName && dt(s.start) === dt(cd.current.sub.start);
            return h('span', { class: 'chip', style: curS ? 'background:var(--fill);color:#fff' : '' },
              `${s.signName} ${dt(s.start)}`);
          }))) : null,
      cd.majors.some((m) => m.alternative)
        ? h('p', { class: 'legend' }, 'Scorpio and Aquarius have two rulers. When both are away from the sign, the years are counted to the one with more planets beside it, Rahu and Ketu included, and on a tie to the one with the higher degree (K.N. Rao, pp. 44 and 73). The other ruler’s length is shown for comparison.')
        : null,
    );
  }
  // Standalone dasha export — the full mahadasha + antardasha timeline with ages.
  // One source of truth: the server's /dashas.md (also on the Export tab and in the
  // group archive), so every route produces exactly the same file.
  const prof = S.profiles.find((p) => p.slug === S.castSlug) ?? {};
  const b = cast.meta.input;
  const dashaUrl = `/api/profiles/${prof.slug}/dashas.md`;
  const dashaFile = () => `${prof.slug ?? 'chart'}-vimshottari-${new Date().toISOString().slice(0, 10)}`;
  const headerLines = [
    `Vimshottari Dasha — ${prof.name ?? ''}`.trim(),
    `${b.date}${b.time ? ` ${b.time}` : ' (time unknown)'}${b.place ? ` · ${b.place}` : ''}`,
    `Balance ${vc.dashaBalance.lord} ${vc.dashaBalance.years.toFixed(2)}y — Moon in ${vc.dashaBalance.nakshatra.name}`,
  ];
  const exportBar = h('div', { style: 'display:flex;gap:6px' },
    h('button', { class: 'btn sm', title: 'Save the full mahadasha + antardasha timeline as Markdown',
      onclick: async () => {
        try { downloadText(await apiText(dashaUrl), `${dashaFile()}.md`); toast('Saved'); }
        catch (e) { toast(`Export failed: ${e.message}`); }
      } }, 'Save .md'),
    h('button', { class: 'btn sm', title: 'Save as PDF',
      onclick: () => exportPDF(dashaUrl, null, `${dashaFile()}.pdf`, headerLines).catch((e) => toast(`PDF failed: ${e.message}`, 4000)) }, 'PDF'),
  );

  pane.replaceChildren(
    h('div', { class: 'card scroll-x', style: 'max-width:760px' },
      h('div', { class: 'bulk-head' },
        h('h3', { style: 'margin:0' }, `Vimshottari — balance ${vc.dashaBalance.lord} ${vc.dashaBalance.years.toFixed(2)}y (Moon in ${vc.dashaBalance.nakshatra.name})`),
        exportBar),
      h('p', { class: 'md-note', style: 'margin:8px 0 8px' },
        h('strong', {}, 'Age'), ' is how old the native is when the period begins; ',
        h('strong', {}, 'Span'), ' is how long it lasts. Click any period to unfold its sub-periods — mahadasha → antardasha → pratyantardasha → sookshma, past or future. The running chain is open and marked ●. 365.25-day years.'),
      table,
    ),
    charaCard,
  );
}

// ————— HUMAN DESIGN —————
// ————— YEAR (Varshaphal) and TRANSITS (gochara) —————
// Both ask the server with a parameter (the year, a date), so they load on
// their own rather than from the cached cast. Dates show in the birth zone.
const ordinal = (n) => {
  const t = n % 100, u = n % 10;
  return `${n}${t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`;
};
const zoned = (iso, tz) => new Intl.DateTimeFormat('en-GB', {
  timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso));
const grahaCell = (key, retro) => h('td', { style: 'white-space:nowrap' },
  h('span', { class: 'sky-sym', style: `--pc:${SKY_COLOR[key] ?? 'var(--ink-3)'}` }, SKY_GLYPH[key] ?? '·'),
  ` ${PLANET_LABELS[key] ?? cap(key)}`, retro ? h('span', { class: 'sky-retro' }, '℞') : null);
const signCell = (sign, deg) => h('td', { style: 'white-space:nowrap' }, skySign(sign), ` ${sign} `,
  deg === null ? null : h('span', { class: 'dim' }, dms(deg)));

function tabYear(pane, p) {
  let year = null;   // null = the year that's running
  const holder = h('div', {}, h('p', { class: 'md-note' }, 'Casting the year…'));
  const label = h('strong', { style: 'font-size:14px' });
  const step = (d) => { if (year) { year += d; load(); } };
  const bar = h('div', { class: 'scope-bar' },
    h('button', { class: 'btn sm', title: 'The year before', onclick: () => step(-1) }, '‹'),
    label,
    h('button', { class: 'btn sm', title: 'The year after', onclick: () => step(1) }, '›'),
    h('button', { class: 'btn sm ghost', onclick: () => { year = null; load(); } }, 'This year'));
  const load = async () => {
    let y;
    try { y = await api(`/api/profiles/${p.slug}/year${year ? `?year=${year}` : ''}`); } catch (e) {
      holder.replaceChildren(h('p', { class: 'warnnote' }, e.message));
      return;
    }
    if (!holder.isConnected) return;
    year = y.year;
    label.textContent = `Varshaphal ${y.year} · the ${ordinal(y.completedYears + 1)} year of life`;
    const tz = p.birth.tz;
    const chartHolder = h('div');
    api(`/api/profiles/${p.slug}/year.svg?year=${y.year}&style=${store.get('cd-chart-style', 'north')}`)
      .then((svg) => { chartHolder.innerHTML = svg; zoomable(chartHolder); });
    const now = new Date().toISOString();
    holder.replaceChildren(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h3', {}, `Annual chart ${y.year}`), chartHolder,
        h('p', { class: 'legend' }, 'Cast for the moment the Sun returns to its sidereal birth degree, at the birthplace. Whole-sign houses from the year lagna.')),
      h('div', {},
        h('div', { class: 'card' }, h('h3', {}, 'The year'),
          h('dl', { class: 'kv' },
            [h('dt', {}, 'Starts'), h('dd', {}, zoned(y.start, tz))],
            [h('dt', {}, 'Ends'), h('dd', {}, zoned(y.end, tz))],
            y.lagna ? [h('dt', {}, 'Year lagna'), h('dd', {}, `${y.lagna.sign} ${dms(y.lagna.degInSign)} · ${y.lagna.nakshatra.name} p${y.lagna.nakshatra.pada} · lord ${cap(y.lagna.lord)}`)] : null,
            y.muntha ? [h('dt', {}, 'Muntha'), h('dd', {}, `${y.muntha.sign}, in the ${ordinal(y.muntha.house)} · lord ${cap(y.muntha.lord)}`)] : null,
            y.yearLords ? [h('dt', {}, 'Return'), h('dd', {}, y.yearLords.day ? 'by day, the Sun above the horizon' : 'by night, the Sun below the horizon')] : null),
          y.caveats.length ? h('p', { class: 'warnnote', style: 'margin:8px 0 0' }, y.caveats.join(' ')) : null),
        h('div', { class: 'card scroll-x' }, h('h3', {}, 'Planets at the return'),
          h('table', { class: 'data' },
            h('tr', {}, ['Graha', 'Sign', 'Nakshatra', 'House'].map((c) => h('th', {}, c))),
            y.planets.map((x) => h('tr', {},
              grahaCell(x.body, x.retro), signCell(x.sign, x.degInSign),
              h('td', {}, `${x.nakshatra.name} p${x.nakshatra.pada}`),
              h('td', { class: 'num' }, x.house === null ? '—' : String(x.house)))))),
        y.yearLords ? h('div', { class: 'card scroll-x' }, h('h3', {}, 'Year-lord candidates'),
          h('table', { class: 'data' },
            h('tr', {}, ['Office', 'Lord'].map((c) => h('th', {}, c))),
            y.yearLords.candidates.map((c) => h('tr', {}, h('td', {}, c.label), grahaCell(c.lord, false)))),
          h('p', { class: 'legend' }, y.yearLords.note)) : null,
        y.mudda ? h('div', { class: 'card scroll-x' }, h('h3', {}, 'Mudda dasha · the year in periods'),
          h('table', { class: 'data' },
            h('tr', {}, ['Lord', 'Starts', 'Ends'].map((c) => h('th', {}, c))),
            y.mudda.periods.map((m) => {
              const cur = m.start <= now && now < m.end;
              const lord = grahaCell(m.lord, false);
              if (m.part !== 'full') lord.append(h('span', { class: 'dim' }, m.part === 'balance' ? ' · balance' : ' · the rest'));
              return h('tr', { class: cur ? 'hl' : '' }, lord,
                h('td', { class: 'num', style: 'white-space:nowrap' }, `${zoned(m.start, tz)}${cur ? ' ●' : ''}`),
                h('td', { class: 'num', style: 'white-space:nowrap' }, zoned(m.end, tz)));
            })),
          h('p', { class: 'legend' }, y.mudda.note)) : null,
      )));
  };
  pane.replaceChildren(h('div', {}, bar, holder));
  load();
}

function tabTransits(pane, p) {
  const today = localDay();
  let on = today;
  const holder = h('div', {}, h('p', { class: 'md-note' }, 'Reading the sky…'));
  const pick = h('input', { type: 'date', value: on, min: '1800-01-01', max: '2399-12-31' });
  pick.addEventListener('change', () => {
    if (inYears(pick.value)) { on = pick.value; load(); }
  });
  const bar = h('div', { class: 'scope-bar' },
    h('label', { class: 'scope-field' }, h('span', {}, 'Date'), pick),
    h('button', { class: 'btn sm ghost', onclick: () => { on = today; pick.value = today; load(); } }, 'Today'));
  const load = async () => {
    let t;
    try { t = await api(`/api/profiles/${p.slug}/transits${on === today ? '' : `?on=${on}`}`); } catch (e) {
      holder.replaceChildren(h('p', { class: 'warnnote' }, e.message));
      return;
    }
    if (!holder.isConnected) return;
    const lagna = t.natal.lagnaSign;
    const ss = t.sadeSati;
    const w = ss.current ?? ss.next;
    const status = ss.active
      ? (ss.phase === 'pause' ? 'Running. Saturn has stepped briefly past the 2nd, retrograde, and comes back.' : `Running now, the ${ss.phase} phase.`)
      : (w ? 'Not running. The next one:' : 'Not running, and none starts in the next 32 years.');
    holder.replaceChildren(
      h('div', { class: 'card scroll-x', style: 'max-width:860px' },
        h('h3', {}, `The grahas on ${on} · from the Moon (${t.natal.moonSign})${lagna ? ` and lagna (${lagna})` : ''}`),
        h('table', { class: 'data' },
          h('tr', {}, ['Graha', 'Sign', 'Nakshatra', 'From Moon', lagna ? 'From lagna' : null, 'Leaves sign'].filter(Boolean).map((c) => h('th', {}, c))),
          t.rows.map((r) => h('tr', {},
            grahaCell(r.key, r.retro), signCell(r.sign, r.degInSign),
            h('td', {}, `${r.nakshatra.name} p${r.nakshatra.pada}`),
            h('td', { class: 'num' }, String(r.fromMoon)),
            lagna ? h('td', { class: 'num' }, String(r.fromLagna)) : null,
            h('td', { class: 'num', style: 'white-space:nowrap' }, r.stay.until ? [dt(r.stay.until), ' → ', skySign(r.stay.to)] : '—')))),
        h('p', { class: 'legend' }, `Houses count whole-sign from the natal Moon${lagna ? ' and lagna' : ''}. Sidereal (Lahiri), mean nodes.${lagna ? '' : ' No birth time, so no lagna column.'}`)),
      h('div', { class: 'card scroll-x', style: 'max-width:860px' }, h('h3', {}, 'Sade Sati'),
        h('p', { style: 'margin:0 0 8px' }, status, w ? h('strong', {}, ` ${dt(w.start)} → ${dt(w.end)}`) : null),
        w ? h('table', { class: 'data' },
          h('tr', {}, ['Phase', 'Saturn in', 'From', 'To'].map((c) => h('th', {}, c))),
          w.phases.map((ph) => h('tr', { class: ss.active && ss.phase === ph.phase ? 'hl' : '' },
            h('td', {}, `${cap(ph.phase)} · ${ordinal(ph.house)} from the Moon`),
            signCell(ph.sign, null),
            h('td', { class: 'num' }, dt(ph.from)), h('td', { class: 'num' }, dt(ph.to))))) : null,
        h('p', { class: 'legend' }, `Saturn through the 12th, 1st and 2nd signs from the natal Moon (${ss.moonSign}). A short retrograde step back out counts inside it, so the phases can overlap.`)));
  };
  pane.replaceChildren(h('div', {}, bar, holder));
  load();
}

// ————— A second person, for the comparisons —————
// Picked from the desk and remembered per person, so a comparison stays
// where it was left.
function personPicker(p, key, onPick) {
  const others = S.profiles.filter((x) => x.slug !== p.slug).sort((a, b) => a.name.localeCompare(b.name));
  let other = store.get(`${key}-${p.slug}`, null);
  if (!others.some((x) => x.slug === other)) other = others[0]?.slug ?? null;
  const sel = h('select', {}, others.map((x) => h('option', { value: x.slug, ...(x.slug === other ? { selected: '' } : {}) }, x.name)));
  sel.addEventListener('change', () => { other = sel.value; store.set(`${key}-${p.slug}`, other); onPick(other); });
  return { el: h('label', { class: 'scope-field' }, h('span', {}, 'With'), sel), get: () => other };
}

// ————— TROPICAL: the Western view, its year and its comparisons —————
// Natal (the wheel and positions), the solar return with that year's
// profection, and synastry with anyone on the desk. Whole-sign houses from
// the tropical ascendant throughout; the Vedic tabs stay sidereal.
const tropLabel = (k) => ({ rahu: 'North Node', ketu: 'South Node', asc: 'Ascendant', mc: 'MC' }[k] ?? PLANET_LABELS[k] ?? cap(k));
const tropPositions = (bodies, asc, title) => h('div', { class: 'card scroll-x' }, h('h3', {}, title),
  h('table', { class: 'data' },
    h('tr', {}, ['Point', 'Sign', 'House', ''].map((c) => h('th', {}, c))),
    asc ? h('tr', {}, h('td', {}, 'Ascendant'), signCell(asc.signName, asc.degInSign), h('td', { class: 'num' }, '1'), h('td', {}, '')) : null,
    bodies.map((x) => h('tr', {},
      h('td', { style: 'white-space:nowrap' }, h('span', { class: 'sky-sym', style: `--pc:${SKY_COLOR[x.key] ?? 'var(--ink-3)'}` }, SKY_GLYPH[x.key] ?? '·'), ` ${tropLabel(x.key)}`),
      signCell(x.signName, x.degInSign),
      h('td', { class: 'num' }, x.house ?? '—'),
      h('td', {}, x.retro ? h('span', { class: 'sky-retro' }, '℞') : '')))));

function tabTropical(pane, p, cast) {
  let view = store.get('cd-trop-view', 'natal');
  const body = h('div');
  const seg = h('div', { class: 'seg' }, [['natal', 'Natal'], ['return', 'Solar return'], ['synastry', 'Synastry']].map(([k, label]) => h('button', {
    class: k === view ? 'on' : '',
    onclick: (e) => {
      view = k;
      store.set('cd-trop-view', k);
      [...seg.children].forEach((b) => b.classList.toggle('on', b === e.target));
      show();
    },
  }, label)));
  const show = () => (view === 'return' ? tropReturn(body, p) : view === 'synastry' ? tropSynastry(body, p) : tropNatal(body, p, cast));
  pane.replaceChildren(h('div', {}, h('div', { class: 'scope-bar' }, seg), body));
  show();
}

function tropNatal(body, p, cast) {
  const chartBody = h('div');
  const tr = cast.tropical;
  if (cast.meta.timeUnknown) chartBody.replaceChildren(h('p', { class: 'warnnote' }, 'The wheel needs a birth time — the ascendant anchors it.'));
  else {
    api(`/api/profiles/${p.slug}/wheel.svg`).then((svg) => {
      chartBody.innerHTML = svg;
      zoomable(chartBody);
      chartBody.append(h('p', { class: 'legend' }, 'AC on the left horizon · dashed line = MC · whole-sign cusps'));
    });
  }
  body.replaceChildren(h('div', { class: 'grid2' },
    h('div', { class: 'card' },
      h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Tropical wheel'),
        pngButtons(() => chartBody.querySelector('svg'), `${p.slug}-tropical-wheel`)),
      chartBody),
    h('div', {},
      tropPositions(tr.bodies, tr.ascendant, 'Positions · tropical'),
      aspectsCard(cast.vedic.aspects, 'Aspects (zodiac-independent)'))));
}

function tropReturn(body, p) {
  let year = null;   // null = the year that's running
  const holder = h('div', {}, h('p', { class: 'md-note' }, 'Casting the return…'));
  const label = h('strong', { style: 'font-size:14px' });
  const step = (d) => { if (year) { year += d; load(); } };
  const bar = h('div', { class: 'scope-bar' },
    h('button', { class: 'btn sm', title: 'The year before', onclick: () => step(-1) }, '‹'),
    label,
    h('button', { class: 'btn sm', title: 'The year after', onclick: () => step(1) }, '›'),
    h('button', { class: 'btn sm ghost', onclick: () => { year = null; load(); } }, 'This year'));
  const load = async () => {
    let r;
    try { r = await api(`/api/profiles/${p.slug}/solar-return${year ? `?year=${year}` : ''}`); } catch (e) {
      holder.replaceChildren(h('p', { class: 'warnnote' }, e.message));
      return;
    }
    if (!holder.isConnected) return;
    year = r.year;
    label.textContent = `Solar return ${r.year} · the ${ordinal(r.completedYears + 1)} year of life`;
    const tz = p.birth.tz;
    const c = r.chart;
    const wheel = h('div');
    if (c.ascendant) {
      api(`/api/profiles/${p.slug}/solar-return.svg?year=${r.year}`).then((svg) => {
        wheel.innerHTML = svg;
        zoomable(wheel);
        wheel.append(h('p', { class: 'legend' }, 'The return cast for the birthplace · AC on the left horizon · whole-sign cusps'));
      });
    } else wheel.replaceChildren(h('p', { class: 'warnnote' }, 'No wheel without a birth time: the return moment is uncertain by up to half a day.'));
    holder.replaceChildren(h('div', { class: 'grid2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, `Return wheel ${r.year}`),
          pngButtons(() => wheel.querySelector('svg'), `${p.slug}-solar-return-${r.year}`)),
        wheel),
      h('div', {},
        h('div', { class: 'card' }, h('h3', {}, 'The year'),
          h('dl', { class: 'kv' },
            [h('dt', {}, 'Starts'), h('dd', {}, zoned(r.start, tz))],
            [h('dt', {}, 'Ends'), h('dd', {}, zoned(r.end, tz))],
            c.ascendant ? [h('dt', {}, 'Ascendant'), h('dd', {}, `${c.ascendant.signName} ${dms(c.ascendant.degInSign)} · MC ${c.mc.signName} ${dms(c.mc.degInSign)}`)] : null,
            r.profection ? [h('dt', {}, 'Profection'), h('dd', {}, `a ${ordinal(r.profection.house)}-house year · ${r.profection.sign}`)] : null,
            r.profection ? [h('dt', {}, 'Lord of the year'), h('dd', {}, cap(r.profection.lordOfYear))] : null),
          r.caveats.length ? h('p', { class: 'warnnote', style: 'margin:8px 0 0' }, r.caveats.join(' ')) : null,
          h('p', { class: 'legend' }, 'Profections move the rising sign one sign a year; the lord of the year is that sign’s traditional ruler.')),
        tropPositions(c.bodies, c.ascendant, 'Positions at the return'))));
  };
  body.replaceChildren(h('div', {}, bar, holder));
  load();
}

function tropSynastry(body, p) {
  const holder = h('div');
  const picker = personPicker(p, 'cd-syn', () => load());
  const load = async () => {
    const other = picker.get();
    if (!other) { holder.replaceChildren(h('p', { class: 'md-note' }, 'Add a second person to compare charts.')); return; }
    holder.replaceChildren(h('p', { class: 'md-note' }, 'Comparing…'));
    let s;
    try { s = await api(`/api/profiles/${p.slug}/synastry?with=${other}`); } catch (e) {
      holder.replaceChildren(h('p', { class: 'warnnote' }, e.message));
      return;
    }
    if (!holder.isConnected) return;
    const nameB = S.profiles.find((x) => x.slug === other)?.name ?? other;
    const overlay = (list, who, into) => h('div', { class: 'card scroll-x' }, h('h3', {}, `${who}’s planets in ${into}’s houses`),
      list ? h('table', { class: 'data' },
        h('tr', {}, ['Point', 'Sign', 'House'].map((c) => h('th', {}, c))),
        list.map((x) => h('tr', {}, h('td', {}, tropLabel(x.key)), signCell(x.sign, null), h('td', { class: 'num' }, String(x.house)))))
        : h('p', { class: 'md-note' }, `${into} has no birth time, so there are no houses to place them in.`));
    holder.replaceChildren(
      h('div', { class: 'card scroll-x', style: 'max-width:860px' }, h('h3', {}, `Aspects between the charts · ${s.aspects.length}, tightest first`),
        h('table', { class: 'data' },
          h('tr', {}, [p.name, 'Aspect', nameB, 'Orb'].map((c) => h('th', {}, c))),
          s.aspects.map((a) => h('tr', {},
            h('td', {}, tropLabel(a.a)), h('td', { class: 'mono asp-type' }, a.type), h('td', {}, tropLabel(a.b)),
            h('td', { class: 'num' + (a.orb < 1 ? ' tight' : '') }, dms(a.orb))))),
        s.caveats.length ? h('p', { class: 'warnnote' }, s.caveats.join('. ') + '.') : null,
        h('p', { class: 'legend' }, 'Tropical. The Sun and Moon carry a 10° orb, every other point 7°; a pair allows the larger, sextiles half. North Node only.')),
      h('div', { class: 'grid2 grid-even', style: 'max-width:860px' }, overlay(s.aInB, p.name, nameB), overlay(s.bInA, nameB, p.name)));
  };
  body.replaceChildren(h('div', {}, h('div', { class: 'scope-bar' }, picker.el), holder));
  load();
}

// ————— COMPATIBILITY (Ashtakoota + Mangal dosha) —————
// The classical tables score a few kootas by role (the groom's side and the
// bride's). The desk records no gender, so both readings are computed and the
// switch picks which one the table shows.
const fmtPts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const MANGAL_FROM = { lagna: 'the lagna', moon: 'the Moon', venus: 'Venus' };
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

function tabCompat(pane, p, view = 'match') {
  const holder = h('div');
  const picker = personPicker(p, 'cd-match', () => load());
  let way = 0;   // 0 = this person in the groom's place, 1 = the other person
  // a clock time from the API ({time, day}), and a window between two of them
  const clockText = (c) => `${c.time}${c.day === -1 ? ' the day before' : c.day === 1 ? ' the next day' : c.day ? ` (${c.day > 0 ? '+' : ''}${c.day} days)` : ''}`;
  const spanText = (w) => `${clockText(w.fromClock)}–${clockText(w.toClock)}`;
  // houses in the other's chart: the 1st and 7th marked as links, the dusthanas as hard
  const houseCell = (n) => h('td', { class: 'num' + (n === 1 || n === 7 ? ' link' : n === 6 || n === 8 || n === 12 ? ' hard' : '') }, n === null ? '—' : ordinal(n));
  const load = async () => {
    const other = picker.get();
    if (!other) { holder.replaceChildren(h('p', { class: 'md-note' }, 'Add a second person to compare charts.')); return; }
    // on a phone the notes on how things are counted fold away
    const phone = matchMedia('(max-width: 760px)').matches;
    const legendEl = (text) => (phone
      ? h('details', { class: 'legend-fold' }, h('summary', {}, 'How this is counted'), h('p', { class: 'legend' }, text))
      : h('p', { class: 'legend' }, text));
    // ————— on a date: both people that day, and what lands where the two charts touch —————
    const onDateCard = () => {
      const memo = `cd-ondate-${p.slug}-${other}`;   // a day that was picked; without one the page opens on today
      const input = h('input', { type: 'date', value: store.get(memo, localDay()), min: '1800-01-01', max: '2399-12-31', 'aria-label': 'Date' });
      const body = h('div', {});
      const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      const nice = (iso) => dayFmt.format(Date.parse(iso));
      const ordOr = (n) => (n === null ? '—' : ordinal(n));
      const glyphOf = (lord) => h('span', { class: 'sky-sym', style: `--pc:${PLANET_COLOR[lord.toLowerCase()] ?? 'var(--ink-2)'}` }, PLANET_GLYPH[lord.toLowerCase()] ?? '');
      const person = (x) => h('div', {},
        h('div', { class: 'pd-name' }, x.fullName ?? x.name),
        x.notYetBorn ? h('div', { class: 'pd-when' }, 'Not born yet') : null,
        x.chain ? h('div', { class: 'pd-chain' }, [x.chain.md.lord, x.chain.ad.lord, x.chain.pd.lord].map((l, i) => [i ? ' / ' : '', glyphOf(l), ' ', l]))
          : x.notYetBorn ? null : h('div', { class: 'pd-when' }, 'Past the 120 years the dashas cover'),
        x.chain ? h('div', { class: 'pd-when' }, `${x.chain.ad.lord} sub-period ${nice(x.chain.ad.start)} – ${nice(x.chain.ad.end)}`) : null,
        x.chain ? h('div', { class: 'pd-when' }, `${x.chain.pd.lord} sub-sub-period ${nice(x.chain.pd.start)} – ${nice(x.chain.pd.end)}`) : null,
        x.chain && x.timeUnknown ? h('div', { class: 'pd-when' }, 'No birth time: these dates can be off by years') : null,
        x.sadeSati ? h('div', { class: 'pd-when' }, `Sade Sati, ${x.sadeSati} phase`) : null);
      const quiet = (text) => h('p', { class: 'dim', style: 'margin:4px 0' }, text);
      const list = (items, x) => (items.length ? h('ul', { class: 'pd-list' }, items.map((i) => h('li', {}, i.text))) : quiet(x.notYetBorn ? 'Not born yet.' : 'Nothing within orb.'));
      const render = (r) => {
        const { a, b } = r.people;
        const near = [...r.eclipses, ...r.stations].sort((x, y) => x.at.localeCompare(y.at));
        return [
          h('div', { class: 'pd-pair' }, person(a), person(b)),
          h('p', { class: 'cross-title' }, 'Where it lands between the two'),
          r.shared.length ? h('ul', { class: 'pd-list pd-shared' }, r.shared.map((x) => h('li', {}, x.text)))
            : quiet(a.notYetBorn || b.notYetBorn ? 'Nothing to read between them yet.' : 'Nothing lands where the two charts touch on this date.'),
          r.links.length ? h('p', { class: 'pd-when', style: 'margin:6px 0 0' }, `Where the charts touch: ${r.links.join('; ')}.`) : null,
          h('div', { class: 'pd-pair' },
            h('div', {}, h('p', { class: 'cross-title' }, `${a.name} on their own`), list(r.hits.a, a)),
            h('div', {}, h('p', { class: 'cross-title' }, `${b.name} on their own`), list(r.hits.b, b))),
          near.length ? [h('p', { class: 'cross-title' }, 'Eclipses and stations near the date'),
            h('ul', { class: 'pd-list' }, near.map((e) => h('li', {}, `${cap(e.label)} · ${a.name} ${ordOr(e.houses.a.fromLagna)} / ${ordOr(e.houses.a.fromMoon)} · ${b.name} ${ordOr(e.houses.b.fromLagna)} / ${ordOr(e.houses.b.fromMoon)}`)))] : null,
          h('details', { class: 'pd-sky' }, h('summary', {}, 'The sky that day'),
            h('table', { class: 'data' },
              h('tr', {}, ['', 'position', a.name, b.name].map((c) => h('th', {}, c))),
              r.sky.map((x) => h('tr', {},
                h('td', {}, glyphOf(x.key), ' ', cap(x.key)),
                h('td', { class: 'num' }, `${x.sign} ${Math.floor(x.deg)}°${x.retro ? ' R' : ''}`),
                h('td', { class: 'num' }, `${ordOr(x.a.fromLagna)} / ${ordOr(x.a.fromMoon)}`),
                h('td', { class: 'num' }, `${ordOr(x.b.fromLagna)} / ${ordOr(x.b.fromMoon)}`)))),
            h('p', { class: 'legend' }, 'Houses from the lagna / from the Moon. Eclipses and stations list their houses the same way.')),
          legendEl(r.rule),
        ];
      };
      let seq = 0, shown = null;   // the day on screen: the field can be empty or half typed when Save is pressed
      const run = async () => {
        const mine = ++seq;
        body.replaceChildren(h('p', { class: 'md-note' }, 'Reading the date…'));
        try {
          const r = await api(`/api/profiles/${p.slug}/compatibility/on?with=${other}&date=${input.value}`);
          if (mine === seq) { shown = r.date; body.replaceChildren(h('div', {}, render(r))); }
        } catch (e) { if (mine === seq) body.replaceChildren(h('p', { class: 'warnnote' }, e.message)); }
      };
      input.addEventListener('change', () => { if (inYears(input.value)) { store.set(memo, input.value); run(); } });
      const todayBtn = h('button', { class: 'btn sm', onclick: () => { store.set(memo, null); input.value = localDay(); run(); } }, 'Today');
      const saveBtn = h('button', {
        class: 'btn sm', onclick: async () => {
          if (!shown) return;
          try { downloadText(await apiText(`/api/profiles/${p.slug}/compatibility/on.md?with=${other}&date=${shown}`), `${p.slug}-and-${other}-on-${shown}.md`); toast('Saved to Downloads'); }
          catch (e) { toast('Save failed: ' + e.message); }
        },
      }, 'Save .md');
      run();
      return h('div', { class: 'card', style: 'max-width:860px' },
        h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'On a date'), h('span', { class: 'pd-tools' }, input, todayBtn, saveBtn)),
        body);
    };
    if (view === 'date') { holder.replaceChildren(onDateCard()); return; }

    holder.replaceChildren(h('p', { class: 'md-note' }, 'Comparing…'));
    let m;
    try { m = await api(`/api/profiles/${p.slug}/compatibility?with=${other}`); } catch (e) {
      holder.replaceChildren(h('p', { class: 'warnnote' }, e.message));
      return;
    }
    if (!holder.isConnected) return;
    const nameB = m.with.name;
    const reads = m.readings;
    const same = reads[0].total === reads[1].total && reads[0].kootas.every((k, i) => k.points === reads[1].kootas[i].points);
    // a man and a woman fix who sits in the groom's place; otherwise both readings stay
    const fixedIdx = m.roles?.groom ? reads.findIndex((x) => x.groom === m.roles.groom) : -1;
    if (fixedIdx >= 0) way = fixedIdx;
    const first = (n) => n.split(' ')[0];
    const saveMd = h('button', {
      class: 'btn sm',
      onclick: async () => {
        try {
          const md = await apiText(`/api/profiles/${p.slug}/compatibility.md?with=${other}`);
          downloadText(md, `${p.slug}-and-${other}-compatibility.md`);
          toast('Saved to Downloads');
        } catch (e) { toast('Save failed: ' + e.message); }
      },
    }, 'Save .md');

    // what the eight parts say: where the Moons agree, partly agree and rub
    const summary = (r) => {
      const way2 = (k) => (m.notes.some((n) => n.startsWith(`${k.name} dosha`)) ? ' (a cancellation in the notes)' : '');
      const rows = [
        ['Agree', r.kootas.filter((k) => k.points === k.max).map((k) => `${k.name}, ${k.theme}`)],
        ['Partly', r.kootas.filter((k) => k.points > 0 && k.points < k.max).map((k) => `${k.name} ${fmtPts(k.points)} of ${k.max}, ${k.theme}`)],
        ['Rub', r.kootas.filter((k) => k.points === 0).map((k) => `${k.name}, ${k.theme}${way2(k)}`)],
      ].filter(([, xs]) => xs.length);
      return h('dl', { class: 'kv compat-sum' }, rows.map(([dt, xs]) => [h('dt', {}, dt), h('dd', {}, xs.join(' · '))]));
    };
    // how long each recorded time keeps the score
    const scoreLine = (t) => h('p', {}, t.time
      ? `${t.name}, recorded ${t.time}: the score holds for a birth between ${clockText(t.score.fromClock)} and ${clockText(t.score.toClock)}, while the Moon is in ${t.score.while}.`
      : `${t.note}.`);
    // one direction as two small tables, D1 beside D9 (stacked on a phone)
    const crossHalf = (rows, d, title) => h('table', { class: 'data cross-table' },
      h('tr', {}, h('th', { colspan: 4 }, title)),
      h('tr', {}, ['', 'sign', 'from the lagna', 'from the Moon'].map((c) => h('th', {}, c))),
      rows.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x[d].signName ?? '—'), houseCell(x[d].fromLagna), houseCell(x[d].fromMoon))));
    const crossTable = (rows) => h('div', { class: 'cross-pair' }, crossHalf(rows, 'd1', 'D1, the birth chart'), crossHalf(rows, 'd9', 'D9, the navamsa'));
    // each person a column, like the koota table
    const T = [m.timing.a, m.timing.b];
    const timingTable = h('table', { class: 'data' },
      h('tr', {}, h('th', {}, ''), T.map((t) => h('th', {}, `${t.name} · ${t.time ?? 'no time'}`))),
      [['lagna', 'lagna'], ['navLagna', 'navamsa lagna'], ['navMoon', 'navamsa Moon']].map(([k, label]) => h('tr', {}, h('td', {}, label),
        T.map((t) => h('td', { class: t.time ? 'num' : 'dim' }, t.time ? spanText(t[k]) : '—')))));
    const markers = (s, nameX, nameY) => (s.withheld
      ? h('p', {}, h('strong', {}, `${nameX} against ${nameY}’s markers. `), `${s.withheld}.`)
      : h('div', {},
        h('p', { class: 'cross-title' }, `${nameX} against ${nameY}’s markers`),
        h('p', { class: 'dim', style: 'margin:0 0 4px' }, `Upapada ${s.refs.ul.signName} · the 7th from it ${s.refs.ul7.signName} · Darakaraka ${cap(s.refs.dk.body)} in ${s.refs.dk.signName}`),
        s.hits.length
          ? s.hits.map((x) => h('p', { class: 'spouse-hit' }, x.text))
          : h('p', { style: 'margin:4px 0' }, `${nameX}’s ${s.timeUnknown ? 'Moon falls (no birth time, so no lagna)' : 'lagna and Moon fall'} on none of them.`)));

    const draw = () => {
      const r = reads[same ? 0 : way];
      const groom = r.groom === 'a' ? p.name : nameB, bride = r.groom === 'a' ? nameB : p.name;
      const groomOf = (x) => (x.groom === 'a' ? p.name : nameB);
      const seg = same || fixedIdx >= 0 ? null : h('div', { class: 'seg' }, reads.map((x, i) => h('button', {
        class: i === way ? 'on' : '', onclick: () => { way = i; draw(); },
      }, h('span', { class: 'nm-full' }, `${groomOf(x)} as groom`), h('span', { class: 'nm-first' }, `${first(groomOf(x))} as groom`), ` · ${fmtPts(x.total)}`)));
      const mrow = (who, d) => h('tr', {},
        h('td', {}, who),
        ...['lagna', 'moon', 'venus'].map((k) => h('td', { class: 'num' + (d[k]?.dosha ? ' tight' : ''), 'data-label': { lagna: 'from the lagna', moon: 'from the Moon', venus: 'from Venus' }[k] }, d[k] === null ? '—' : ordinal(d[k].house))),
        h('td', {}, d.present ? `present, from ${andList(d.from.map((k) => MANGAL_FROM[k]))}` : 'not present'));
      const mnotes = [...m.mangal.a.notes, ...m.mangal.b.notes];
      const cards = [
        h('div', { class: 'card scroll-x', style: 'max-width:860px' },
          h('div', { class: 'card-toolbar compat-head' }, h('h3', { style: 'margin:0' }, 'Ashtakoota', h('span', { class: 'h3-names' }, ` · ${p.name} and ${nameB}`)),
            h('span', { class: 'compat-tools', style: 'display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap' }, seg, saveMd)),
          !same && fixedIdx < 0 ? h('p', { class: 'compat-why' }, `${cap(m.roles.why)}.`) : null,
          summary(r),
          h('div', { class: 'compat-total' },
            h('strong', {}, `${fmtPts(r.total)} / 36`),
            h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: `width:${(r.total / 36) * 100}%` })),
            h('span', { class: 'dim' }, same ? 'the same either way round' : `${groom} in the groom’s place, ${bride} in the bride’s${fixedIdx >= 0 ? ', from their genders' : ''}`)),
          h('div', { class: 'compat-time' }, scoreLine(m.timing.a), scoreLine(m.timing.b)),
          h('table', { class: 'data compat-table' },
            h('tr', {}, ['Koota', 'Points', groom, bride, 'Reads'].map((c) => h('th', {}, c))),
            r.kootas.map((k) => h('tr', { class: k.points === 0 ? 'zero' : '' },
              h('td', {}, k.name),
              h('td', { class: 'num', style: 'white-space:nowrap' }, `${fmtPts(k.points)} / ${k.max}`),
              h('td', {}, k.groom), h('td', {}, k.bride),
              h('td', { class: 'dim' }, k.note ?? '')))),
          m.notes.length ? h('ul', { class: 'compat-notes' }, m.notes.map((n) => h('li', {}, n))) : null,
          legendEl(m.standard)),
        h('div', { class: 'card scroll-x', style: 'max-width:860px' }, h('h3', {}, 'Mangal dosha'),
          h('table', { class: 'data mangal-table' },
            h('tr', {}, ['', 'Mars from the lagna', 'from the Moon', 'from Venus', ''].map((c) => h('th', {}, c))),
            mrow(p.name, m.mangal.a), mrow(nameB, m.mangal.b)),
          h('p', { style: 'margin:10px 0 0' }, m.mangal.match),
          mnotes.length ? h('ul', { class: 'compat-notes' }, mnotes.map((n) => h('li', {}, n))) : null,
          legendEl(m.mangal.rule)),
        h('div', { class: 'card scroll-x', style: 'max-width:860px' }, h('h3', {}, 'In each other’s charts'),
          h('p', { class: 'cross-title' }, `${p.name} in ${nameB}’s chart`), crossTable(m.cross.aInB),
          h('p', { class: 'cross-title' }, `${nameB} in ${p.name}’s chart`), crossTable(m.cross.bInA),
          h('p', { class: 'cross-title' }, 'How long the birth times hold'), timingTable,
          legendEl(`${m.cross.rule} ${m.timing.rule}`)),
        h('div', { class: 'card spouse-card', style: 'max-width:860px' }, h('h3', {}, 'Upapada and Darakaraka'),
          markers(m.spouse.aOnB, p.name, nameB), markers(m.spouse.bOnA, nameB, p.name),
          legendEl(m.spouse.rule)),
      ];
      holder.replaceChildren(...(view === 'charts' ? cards.slice(2) : cards.slice(0, 2)));
    };
    draw();
  };
  pane.replaceChildren(h('div', {}, h('div', { class: 'scope-bar compat-bar' }, picker.el), holder));
  load();
}

async function tabHD(pane, p, cast) {
  const hd = cast.hd;
  if (!hd) {
    pane.replaceChildren(h('p', { class: 'warnnote' }, 'No Human Design chart — the design instant (Sun −88°) needs a birth time.'));
    return;
  }
  const graphHolder = h('div');
  api(`/api/profiles/${p.slug}/hd.svg`).then((svg) => { graphHolder.innerHTML = svg; zoomable(graphHolder); });
  const P = hd.personality, D = hd.design;
  pane.replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Bodygraph (computed)'),
        pngButtons(() => graphHolder.querySelector('svg'), `${p.slug}-bodygraph`)),
      graphHolder,
      h('p', { class: 'legend' }, 'Click the plate to enlarge. Gate numbers sit inside their center — the rim shows how it activates (black personality · red design · split when both).')),
    h('div', { class: 'grid2' },
    h('div', {},
      h('div', { class: 'card' }, h('h3', {}, 'Design'),
        h('dl', { class: 'kv' },
          [h('dt', {}, 'Type'), h('dd', {}, hd.type)],
          [h('dt', {}, 'Strategy'), h('dd', {}, hd.strategy)],
          [h('dt', {}, 'Authority'), h('dd', {}, hd.authority)],
          [h('dt', {}, 'Profile'), h('dd', {}, `${hd.profile.label} — ${hd.profile.names} (${hd.profile.angle})`)],
          [h('dt', {}, 'Definition'), h('dd', {}, hd.definition)],
          [h('dt', {}, 'Cross'), h('dd', {}, hd.incarnationCross.label)],
          [h('dt', {}, 'Signature'), h('dd', {}, hd.signature)],
          [h('dt', {}, 'Not-self'), h('dd', {}, hd.notSelfTheme)],
        ),
        h('h3', { style: 'margin-top:14px' }, 'Channels'),
        h('div', {}, hd.channels.length
          ? hd.channels.map((c) => h('p', { style: 'margin:3px 0', class: 'md-note' }, `${c.gates[0]}–${c.gates[1]} ${c.name}`))
          : h('p', { class: 'md-note' }, 'none')),
      ),
      h('div', { class: 'card scroll-x' }, h('h3', {}, 'Activations — gate.line, color, tone'),
        h('table', { class: 'data' },
          h('tr', {}, ['Body', 'Personality', 'c/t', 'Design', 'c/t'].map((c) => h('th', {}, c))),
          P.map((a, i) => h('tr', {},
            h('td', {}, a.label),
            h('td', { class: 'num' }, `${a.gate}.${a.line}`),
            h('td', { class: 'num dim' }, `${a.color}/${a.tone}`),
            h('td', { class: 'num' }, `${D[i].gate}.${D[i].line}`),
            h('td', { class: 'num dim' }, `${D[i].color}/${D[i].tone}`),
          )),
        ),
        h('p', { class: 'legend' }, 'Color and tone are the finer subdivisions of each line — the four Variable arrows on the plate read from the colors of the Design/Personality Sun and Nodes (1–3 point left · 4–6 right).'),
      ),
    ),
  ));
}

// ————— MATRIX —————
async function tabMatrix(pane, p, cast) {
  const mx = cast.matrix;
  const graphHolder = h('div');
  api(`/api/profiles/${p.slug}/matrix.svg`).then((svg) => { graphHolder.innerHTML = svg; zoomable(graphHolder); });
  const today = dt(new Date());
  const ringRow = (pt, big) => {
    const cur = pt.start <= today && today < pt.end;
    return h('tr', { class: `ring-row${cur ? ' hl' : ''}`, style: big ? 'font-weight:600' : '' },
      h('td', { class: 'num', style: 'white-space:nowrap' }, `${pt.label}y${cur ? ' ●' : ''}`),
      h('td', { class: 'num', style: 'white-space:nowrap' }, `${ringMonth(pt.start)} – ${ringMonth(pt.end)}`),
      h('td', { class: 'num' }, String(pt.value)),
      h('td', {}, arcName(pt.value)));
  };
  pane.replaceChildren(
    h('div', { class: 'grid2 ring-grid' },
      h('div', { class: 'card' },
        h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'The octagram'),
          pngButtons(() => graphHolder.querySelector('svg'), `${p.slug}-matrix`)),
        graphHolder,
        h('p', { class: 'legend' }, 'vertices A/B/C/D + corners · center E = the comfort zone · $ marks the money chain · ♥ the love line · dots on the ring are the age points')),
      h('div', {},
        h('div', { class: 'card' }, h('h3', {}, 'Lines'),
          h('dl', { class: 'kv' },
            [h('dt', {}, 'Money'), h('dd', {}, `k1 ${mx.money.k1} · k2 ${mx.money.k2} ($)`)],
            [h('dt', {}, 'Love'), h('dd', {}, `${mx.loveMoneyLine.a} — ♥ ${mx.loveMoneyLine.mid} — ${mx.loveMoneyLine.b}`)],
            [h('dt', {}, 'Paternal'), h('dd', {}, mx.generation.male.triad.join(' · '))],
            [h('dt', {}, 'Maternal'), h('dd', {}, mx.generation.female.triad.join(' · '))],
            [h('dt', {}, 'Soul'), h('dd', {}, `sky ${mx.synthesis.soul.sky} + earth ${mx.synthesis.soul.earth} → ${mx.synthesis.soul.result}`)],
            [h('dt', {}, 'Social'), h('dd', {}, `${mx.synthesis.socialization.m}/${mx.synthesis.socialization.f} → ${mx.synthesis.socialization.result}`)],
            [h('dt', {}, 'Spiritual'), h('dd', {}, mx.synthesis.spiritual)],
          )),
        h('div', { class: 'card scroll-x ring-card' }, h('h3', {}, 'Age ring — which arcanum runs when'),
        h('table', { class: 'data ring-table' },
          h('tr', {}, ['Ages', 'Years', 'Arc.', 'Name'].map((c) => h('th', {}, c))),
          mx.ageRing.flatMap((sec) => [
            h('tr', {}, h('td', { colspan: '4', class: 'mono dim', style: 'padding-top:8px' },
              `${sec.fromAge}–${sec.toAge} · ${sec.from} → ${sec.to}`)),
            ringRow(sec.corner, true),
            ...sec.points.map((pt) => ringRow(pt, pt.bold)),
          ])),
        h('p', { class: 'legend' }, 'Each card runs until the next one starts, so every date from birth to 80 has one, even where the printed ages skip a stretch. Bold rows are the big marks on the ring, the decade corners and the 5-year points. ● is running now. Hover any ring dot for the same reading.')),
      h('div', { class: 'card scroll-x' }, h('h3', {}, 'Chakras (physics / energy / emotions)'),
          h('table', { class: 'data' },
            h('tr', {}, ['Chakra', 'Sphere', 'P', 'E', 'Em'].map((c) => h('th', {}, c))),
            mx.chakras.map((c) => h('tr', {},
              h('td', {}, c.name), h('td', {}, c.label),
              h('td', { class: 'num' }, c.physics), h('td', { class: 'num' }, c.energy), h('td', { class: 'num' }, c.emotions))),
            h('tr', { class: 'hl' },
              h('td', {}, 'Result'), h('td', {}, 'Common zone'),
              h('td', { class: 'num' }, mx.result.physics), h('td', { class: 'num' }, mx.result.energy), h('td', { class: 'num' }, mx.result.emotions)),
          )),
      ),
    ),
  );
}

const ARC_NAMES = { 1: 'The Magician', 2: 'The High Priestess', 3: 'The Empress', 4: 'The Emperor', 5: 'The Hierophant', 6: 'The Lovers', 7: 'The Chariot', 8: 'Strength', 9: 'The Hermit', 10: 'The Wheel', 11: 'Justice', 12: 'The Hanged Man', 13: 'Death', 14: 'Temperance', 15: 'The Devil', 16: 'The Tower', 17: 'The Star', 18: 'The Moon', 19: 'The Sun', 20: 'Judgement', 21: 'The World', 22: 'The Fool' };
const arcName = (n) => ARC_NAMES[n] ?? '';
// a YYYY-MM-DD as "May 2027" — UTC, or a date on the 1st slips a month in any western timezone
const ringMonthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const ringMonth = (iso) => ringMonthFmt.format(Date.parse(iso));
const mdSpan = (text) => {
  const span = h('span');
  span.innerHTML = String(text)
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return span;
};

// ————— typed in a form and not saved yet —————
// A form that waits for Save (the Calculator's save dialog) keeps what is typed in this browser until it is saved or given
// up, so a reload, a closed window or a crash can't take it. Each window has its own draft. The one of a window that is
// closed by now (nobody holds its lock, see WINDOW below) was left behind, and the form opens with it again. The Journal
// saves by itself and has its own way (keepNote).
const DRAFT = 'cd-draft:', DRAFT_DAYS = 30;
const draftSlots = (form = '') => { try { return Object.keys(localStorage).filter((k) => k.startsWith(DRAFT + form)); } catch { return []; } };
let unkept = false;   // something is typed that this browser has no room for
const drafts = {
  keep: (form, d, at = Date.now()) => { unkept = !store.set(`${DRAFT}${form}|${WINDOW}`, { ...d, at }); },
  drop: (form) => { unkept = false; store.drop(`${DRAFT}${form}|${WINDOW}`); },
  /**
   * Hands `take` what closed windows left of a form, the latest first, until a dialog is open. Where it says yes, the draft
   * is this window's from then on. It happens under the closed window's lock, so two windows can't both have it, and never
   * before the caller is done.
   */
  async left(form, take) {
    const at = (slot) => store.get(slot, {}).at;
    for (const slot of draftSlots(`${form}|`).sort((a, b) => at(b) - at(a))) {
      if (document.querySelector('#modal-root .overlay')) return;   // the rest is for other windows: even a look would keep them from it
      const use = (lock) => {
        const d = lock && store.get(slot, null);
        if (!d || !take(d)) return;
        store.drop(slot);
        if (unkept) drafts.keep(form, d, d.at);   // the browser had no room for both
      };
      await (navigator.locks?.request(lockOf(slot.split('|')[1]), { ifAvailable: true }, use) ?? Promise.resolve(true).then(use));
    }
  },
};
// nobody came back for it: private words don't stay in a browser for good
for (const slot of draftSlots()) if (!(store.get(slot, {}).at > Date.now() - DRAFT_DAYS * 864e5)) store.drop(slot);

// ————— JOURNAL: a life through the Vimshottari dashas, with notes —————
// One mahadasha at a time, picked from a row of the nine. Inside it the
// antardashas fold open one by one: closed, a single line (symbol, age,
// dates, the main Matrix card, what eases or strains it, the start of the
// note); open, the lord's geometry, the factors, the note and its own
// sub-periods. Choices and open rows are remembered per person; on a first
// visit the running mahadasha, antardasha and pratyantardasha are open.
const DIGNITY_WORDS = { exalted: 'exalted', mulatrikona: 'mulatrikona', own: 'own sign', friend: 'friend’s sign', enemy: 'enemy’s sign', debilitated: 'debilitated' };

// A note being written lives here and in the browser's storage until the server has it, not in
// its box on the page. So the page can redraw, the app can close and the server can be away for
// a while, and what was typed is still there and gets saved. Each window keeps its own drafts,
// because two can be open on the same note.
const unsaved = new Map();        // "river-okafor|Jupiter/Saturn" → { id, slug, key, text, base, … }
const savedHere = new Map();      // the same id → { text, at, when }: the last save of this window
const NOTE = 'cd-note:', WINDOW = Math.random().toString(36).slice(2, 10);
const lockOf = (win) => `cd-window:${win}`;
navigator.locks?.request(lockOf(WINDOW), () => new Promise(() => {})).catch(() => {});   // held for as long as this window is open
const boxes = new Map();          // the same id → its box on the page
const leftBehind = new Set();     // ids with words from a closed window, while their box is in use here
let notesChanged = () => {};      // the open journal lists what is still waiting
let marks = 0;
/**
 * Every change of a draft goes through here. New words get a new `mark`, by which the server knows
 * whether it has written them: a window that closes at once, or whose answer gets lost, never hears
 * it. `after` lists the marks sent since `base`, the version these words started from.
 */
function keepNote(n, change = {}) {
  Object.assign(n, change);
  if ('text' in change) n.mark = `${WINDOW}-${marks++}`;
  if ('base' in change) n.after = [];
  unsaved.set(n.id, n);
  const { text, mark, base, after, from, to, created, gaveUp } = n;
  n.kept = store.set(`${NOTE}${n.id}|${WINDOW}`, { text, mark, base, after, from, to, created, gaveUp });
}
function dropNote(n) {
  clearTimeout(n.timer);
  unsaved.delete(n.id);
  store.drop(`${NOTE}${n.id}|${WINDOW}`);
}
const sendSoon = (n, ms) => { clearTimeout(n.timer); n.timer = setTimeout(() => sendNote(n), ms); };
const postNote = (slug, body, more) => fetch(`/api/profiles/${slug}/journal/note`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout?.(10_000 + body.length / 10), ...more });
/** Save one note. One request at a time, since the next one starts from what this one saved. */
function sendNote(n) {
  clearTimeout(n.timer);
  if (n.sending || n.clash) return n.sending;
  if (n.after.at(-1) !== n.mark) keepNote(n, { after: [...n.after, n.mark] });
  const { key, text, mark, base, after, from, to, created, gaveUp } = n, body = JSON.stringify({ key, text, mark, base, after, from, to, created, gaveUp });
  n.sending = (async () => {
    let done = false, moved = false, again = false;
    n.problem = null;
    try {
      // keepalive: the save completes even if the page is closed straight after (browsers allow that up to 64 KB)
      const r = await postNote(n.slug, body, { keepalive: body.length < 20000 });
      const a = await r.json().catch(() => ({}));
      if (r.ok && typeof a.text === 'string' && a.text.endsWith(text.trim() ? text : '')) {
        moved = a.key !== key;                                          // the birth details changed since this page was opened
        done = n.mark === mark;
        const is = a.now ?? a;                                          // a save that was sent again: the note as it is by now
        if (!moved) savedHere.set(n.id, { ...is, when: performance.now() });
        if (n.period) n.period.noteAt = is.at;
        if (done) {
          dropNote(n);
          if (is.text !== text && (a.now || is.text)) n.fill?.(is.text);  // with what was added elsewhere
        } else {                                                        // more was typed meanwhile
          // `kept`: another device's words stand in front of these, and this page hasn't shown them. The server knows by the marks
          if (n.after.includes(mark)) keepNote(n, { gaveUp: undefined, ...(a.kept ? {} : { base: a.at }) });
          sendSoon(n, 900);
        }
      } else if (r.ok) throw new Error('something else answers at this address');
      else if (r.status === 409 && a.current && n.chose?.mark === mark && n.mark === mark) {   // changed once more after the question was answered, and nothing typed since
        keepNote(n, { base: a.current.at, text: n.chose.from(a.current.text) });
        n.chose.mark = n.mark;
        n.fill?.(n.text);
        sendSoon(n, 0);
      } else if (r.status === 409 && a.current?.at === null && a.key.includes('@') && !boxes.get(n.id)?.isConnected) {
        keepNote(n, { base: null });                                    // removed from “Notes without a period”, and no box here to ask in: these words go there
        again = true;
      } else if (r.status === 409 && a.current) {                       // changed in another window
        n.clash = a.current;
        if (!boxes.get(n.id)?.isConnected) toast(`A note of ${S.profiles.find((p) => p.slug === n.slug)?.name ?? n.slug} was also changed in another window. Their Journal asks which one to keep.`, 6000);
      } else if (r.status === 404) n.problem = 'Not saved: the person this was written for was deleted.';
      else if (r.status < 500) n.problem = `Not saved: ${String(a.error ?? r.status).replace(/^bad text: /, '')}.`;
      else throw new Error(a.error || 'Chart Desk can’t be reached');
    } catch (e) {                                                      // the server is away, or can't write
      const away = e instanceof TypeError || e instanceof DOMException;
      n.problem = `Not saved yet: ${away ? 'Chart Desk isn’t answering' : e.message}. ${n.kept ? 'Your words are kept in this browser' : 'Keep this page open'}, and it tries again every few seconds.`;
      sendSoon(n, 5000);
    }
    n.sending = null;
    n.show?.(done, moved);
    notesChanged();
    if (again) await sendNote(n);
  })();
  return n.sending;
}
/**
 * Take up what closed windows left in the browser's storage. A window that is still open saves its
 * own. Where this window has a box open on the same period, the journal offers them instead: they
 * must not get mixed up with what is being typed.
 */
async function gatherNotes(slug = '') {
  const locks = await navigator.locks?.query().catch(() => null);
  const open = new Set(locks?.held.map((l) => l.name));
  for (const id of leftBehind) if (!slug || id.startsWith(`${slug}|`)) leftBehind.delete(id);   // another window may have taken it up since
  let slots = [];
  try { slots = Object.keys(localStorage).filter((k) => k.startsWith(NOTE)); } catch { /* the browser's storage is switched off */ }
  for (const slot of slots) {
    const [who, key, win] = slot.slice(NOTE.length).split('|'), id = `${who}|${key}`, d = store.get(slot, null);
    if (win === WINDOW || open.has(lockOf(win)) || (slug && who !== slug) || typeof d?.text !== 'string') continue;
    const person = S.profiles.find((p) => p.slug === who);
    if (!person || (d.created && person.created && d.created !== person.created)) continue;   // deleted since: it waits, in case they come back
    const r = await postNote(who, JSON.stringify({ mark: d.mark, check: true })).catch(() => null), { saved } = await r?.json().catch(() => ({})) ?? {};
    if (saved) { store.drop(slot); continue; }
    if (saved !== false) continue;                                      // no answer from Chart Desk: they stay for the next round
    if (!store.get(slot, null)) continue;                               // another window took them up meanwhile
    if (unsaved.has(id) || boxes.get(id)?.isConnected) { leftBehind.add(id); continue; }
    const n = { after: [], ...d, id, slug: who, key };
    keepNote(n);
    if (n.kept) store.drop(slot);
    sendSoon(n, 900);
  }
  notesChanged();
}
setTimeout(() => gatherNotes(), 5000);
setInterval(() => gatherNotes(), 30_000);
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const n of unsaved.values()) sendNote(n); });
// where the browser can't keep the words for later, closing the page would lose them
addEventListener('beforeunload', (e) => { if (unkept || [...unsaved.values()].some((n) => !n.kept && (n.clash || n.problem))) { e.preventDefault(); e.returnValue = 'unsaved'; } });

function tabJournal(pane, p, at = null) {
  const holder = h('div', {}, h('p', { class: 'md-note' }, 'Opening the journal…'));
  pane.replaceChildren(holder);
  const openKey = `cd-journal-open-${p.slug}`, pickKey = `cd-journal-md-${p.slug}`;
  const opened = new Set(store.get(openKey, []));
  const firstVisit = !store.get(pickKey, null);
  const remember = (key, isOpen) => { if (isOpen) opened.add(key); else opened.delete(key); store.set(openKey, [...opened]); };
  const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const day = (iso) => dayFmt.format(Date.parse(iso));
  const spanText = (s) => [s.years ? `${s.years}y` : '', s.months ? `${s.months}m` : '', `${s.days}d`].filter(Boolean).join(' ');
  const deg = (d) => `${Math.floor(d)}°${String(Math.floor((d % 1) * 60)).padStart(2, '0')}′`;
  const glyph = (lord, cls = 'jr-glyph') => {
    const b = lord.toLowerCase();
    return h('span', { class: `sky-sym ${cls}`, style: `--pc:${PLANET_COLOR[b] ?? 'var(--ink-2)'}`, title: lord }, PLANET_GLYPH[b] ?? '·');
  };
  const geoLine = (g) => h('div', { class: 'jr-geo' },
    h('span', { class: 'sky-sym', style: `--pc:${signColor(g.signName)}`, title: g.signName }, signGlyph(g.signName)), ' ',
    [`${g.signName} ${deg(g.deg)}${g.retro ? ' R' : ''}`, `${g.nakshatra} ${g.pada}`, g.house ? `${ordinal(g.house)} house` : null,
      DIGNITY_WORDS[g.dignity] ?? null, g.karaka?.name].filter(Boolean).join(' · '));
  // what eases and what strains a period, and the Matrix cards running in it
  const facts = (m, cardRow) => h('dl', { class: 'kv jr-facts' },
    m.eases ? [h('dt', { class: 'ease' }, 'eases'), h('dd', {}, m.list.filter((x) => x.tone === 'ease').map((x) => x.text).join(' · '))] : null,
    m.strains ? [h('dt', { class: 'strain' }, 'strains'), h('dd', {}, m.list.filter((x) => x.tone === 'strain').map((x) => x.text).join(' · '))] : null,
    cardRow);
  const cards = (a) => a.map((x, i) => [i ? ' · ' : '', x.main && a.length > 1 ? h('strong', {}, `${x.value} ${x.name}`) : `${x.value} ${x.name}`]);
  const mainCard = (a) => { const x = a.find((y) => y.main) ?? a[0]; return x ? `${x.value} ${x.name}` : ''; };
  const tally = (m) => h('span', { class: 'jr-tally', title: `${m.eases} ease · ${m.strains} strain` },
    m.eases ? h('span', { class: 'ease' }, `+${m.eases}`) : null, m.strains ? h('span', { class: 'strain' }, `−${m.strains}`) : null);
  const firstLine = (t) => (t ?? '').trim().split('\n')[0];
  const phone = matchMedia('(max-width: 760px)').matches;

  // a note box: grows with its text, saves a moment after typing stops and on leaving it
  const btn = (label, onclick) => h('button', { class: 'btn sm', onclick }, label);
  const lords = (key) => key.split('@')[0].split('/').join(' / ');
  const noteBox = (period, placeholder, onText) => {
    const id = `${p.slug}|${period.key}`, here = savedHere.get(id);
    if (here?.when > asked) { period.note = here.text; period.noteAt = here.at; }   // saved from this window since the journal was fetched
    const rowsFor = (t) => Math.min(14, Math.max(1, t.split('\n').length + Math.floor(t.length / 90)));
    const start = unsaved.get(id)?.text ?? period.note;
    const ta = h('textarea', { class: 'jr-note', rows: String(rowsFor(start)), placeholder, 'data-key': period.key }, start);
    const status = h('span', { class: 'jr-saved' });
    const msg = h('div', { class: 'jr-msg', role: 'status' });
    let given = null;                                       // the version put aside for the other one, until more is typed
    const put = (text) => { period.note = text; ta.rows = rowsFor(text); onText?.(text); };   // the journal in memory follows the box
    const draft = () => follow(unsaved.get(id) ?? { id, slug: p.slug, key: period.key, base: period.noteAt, after: [], from: period.start.slice(0, 10), to: period.end.slice(0, 10), created: p.created });
    const show = (saved, moved) => {
      const n = unsaved.get(id);
      status.textContent = saved ? 'saved' : '';
      if (saved) setTimeout(() => { status.textContent = ''; }, 1600);
      if (moved) ta.readOnly = true;
      // `both`: the other version, then this one. Otherwise this one is put aside.
      const settle = (both) => {
        const mine = n.text, from = (other) => (both ? [other, mine].filter((t) => t.trim()).join('\n\n') : other), text = from(n.clash.text);
        given = both || !mine.trim() ? null : { text: mine, clash: n.clash, base: false };   // no version's: the question is asked again, in any window
        period.noteAt = n.clash.at;
        fill(text);
        keepNote(n, { text, base: n.clash.at, clash: null, gaveUp: both ? undefined : mine });
        n.chose = { mark: n.mark, from };
        sendNote(n);
        show();
      };
      msg.replaceChildren(...(moved ? ['The birth details changed since this page was opened. What you wrote is kept under “Notes without a period”. ', btn('Open the journal again', () => tabJournal(pane, p))]
        : n?.clash?.text ? [
          'This note was also changed in another window. It reads:',
          h('div', { class: 'jr-other' }, n.clash.text),
          btn('Keep both', () => settle(true)), ' ',
          btn('Take the other one', () => settle(false)),
        ] : n?.clash ? ['This note was deleted in another window. ', btn('Keep mine', () => settle(true)), ' ', btn('Delete it here too', () => settle(false))]
          : n?.problem ? [n.problem]
          : given ? ['Your version was put aside, with a copy in data/history. ', btn('Bring it back', () => {
            fill(given.text);
            keepNote(draft(), given);
            given = null;
            show();
          })] : []));
      if (n?.clash && !n.kept) msg.append(' This browser can’t keep your words for later, so choose before you close the page.');
      notesChanged();
    };
    const fill = (text) => { ta.value = text; put(text); };
    const follow = (n) => Object.assign(n, { period, show, fill });
    boxes.set(id, ta);
    ta.addEventListener('input', () => {
      put(ta.value);
      const n = draft();
      keepNote(n, { text: ta.value });
      sendSoon(n, 900);
      if (given) { given = null; show(); }
    });
    ta.addEventListener('blur', () => { const n = unsaved.get(id); if (n) sendNote(n); });
    if (unsaved.has(id)) { put(draft().text); show(); }
    return h('div', { class: 'jr-notebox' }, ta, status, msg);
  };
  // a folding row whose body is built the first time it opens
  const fold = (cls, key, isNow, summary, body) => {
    const d = h('details', { class: cls, ...(opened.has(key) || (firstVisit && isNow) ? { open: '' } : {}) }, summary);
    let filled = false;
    const fill = () => { if (!filled && d.open) { d.append(body()); filled = true; } };
    d.addEventListener('toggle', () => { fill(); remember(key, d.open); });
    fill();
    return d;
  };

  const pdRow = (pd) => h('div', { class: 'jr-pd' + (pd.now ? ' now' : '') },
    h('span', { class: 'jr-who' }, glyph(pd.lord), h('span', {}, pd.lord), pd.now ? h('span', { class: 'jr-now' }, 'now') : null),
    h('span', { class: 'jr-age' }, pd.ageStart),
    h('span', { class: 'jr-when' }, `${day(pd.start)} · ${spanText(pd.span)}`),
    h('span', { class: 'jr-card' }, cards(pd.arcana)),
    noteBox(pd, 'what happened in these weeks…'));
  const adRow = (ad) => {
    const snip = h('span', { class: 'jr-snip' }, firstLine(ad.note));
    const noted = ad.pratyantardashas.filter((x) => x.note).length;
    return fold('jr-ad' + (ad.now ? ' now' : ''), ad.key, ad.now,
      h('summary', {},
        h('span', { class: 'jr-who' }, glyph(ad.lord), h('strong', {}, ad.lord), ad.now ? h('span', { class: 'jr-now' }, 'now') : null),
        h('span', { class: 'jr-age' }, ad.ageStart),
        h('span', { class: 'jr-when' }, `${day(ad.start)} · ${spanText(ad.span)}`),
        h('span', { class: 'jr-card' }, mainCard(ad.arcana)),
        tally(ad.markers),
        snip),
      () => h('div', { class: 'jr-adbody' },
        geoLine(ad.geometry),
        facts(ad.markers, [h('dt', {}, 'cards'), h('dd', {}, cards(ad.arcana))]),
        noteBox(ad, 'what happened, what you were thinking…', (text) => { snip.textContent = firstLine(text); }),
        fold('jr-pds', `${ad.key}#pds`, ad.now,
          h('summary', {}, `${ad.pratyantardashas.length} sub-periods${noted ? ` · ${noted} with notes` : ''}`),
          () => h('div', { class: 'jr-pdlist' }, ad.pratyantardashas.map(pdRow)))));
  };
  const mdCard = (md) => h('div', { class: 'card jr-mdcard' + (md.now ? ' now' : '') },
    h('div', { class: 'jr-mdhead' },
      glyph(md.lord, 'jr-bigglyph'),
      h('div', {},
        h('div', { class: 'jr-mdtitle' }, `${md.lord} mahadasha`, md.now ? h('span', { class: 'jr-now' }, 'now') : null),
        h('div', { class: 'jr-mdmeta' }, `${day(md.start)} – ${day(md.end)} · ages ${md.ageStart}–${md.ageEnd} · ${spanText(md.span)} · (${ordinal(md.sequence)}) ${md.tara}`)),
      tally(md.markers)),
    geoLine(md.geometry),
    facts(md.markers, [h('dt', {}, 'opens with'), h('dd', {}, md.opensWith ? `${md.opensWith.value} ${md.opensWith.name}` : 'past the Matrix ring (80)')]),
    noteBox(md, 'what this mahadasha has been about…'),
    h('h3', { class: 'jr-subhead' }, `${md.lord}’s sub-periods`),
    h('div', { class: 'jr-ads' }, md.antardashas.map(adRow)));

  // notes whose period is not on this chart any more, since the birth details changed
  const looseCard = (loose) => h('div', { class: 'card jr-loose' },
    h('h3', {}, 'Notes without a period'),
    h('p', { class: 'md-note' }, 'The birth details changed after these were written, and on this chart their years belong to other periods, or come before the birth. Copy the words to the period they belong to, then remove them here.'),
    loose.map((n) => {
      const row = h('div', { class: 'jr-looserow' },
        h('div', { class: 'jr-when' }, lords(n.key), n.from ? ` · ${day(n.from)}${n.to ? ` – ${day(n.to)}` : ''}` : '', n.now ? `, now ${lords(n.now)}` : ''),
        h('div', { class: 'jr-other' }, n.note),
        h('button', {
          class: 'btn sm', onclick: async () => {
            if (!confirm('Remove this note?')) return;
            try {
              await api(`/api/profiles/${p.slug}/journal/note`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: n.key, text: '', base: n.noteAt }) });
              row.remove();
            } catch (e) { toast(`Not removed: ${e.message}`, 4000); }
          },
        }, 'Remove'));
      return row;
    }));

  // what is still unsaved goes to the server first, so the journal comes back with it
  const mine = () => [...unsaved.values()].filter((n) => n.slug === p.slug);
  let asked = 0;
  const sendMine = () => Promise.all(mine().map(sendNote));
  sendMine().then(() => gatherNotes(p.slug)).then(sendMine).then(() => { asked = performance.now(); return api(`/api/profiles/${p.slug}/journal`); }).then((j) => {
    if (!holder.isConnected) return;
    for (const x of j.periods.flatMap((md) => [md, ...md.antardashas.flatMap((ad) => [ad, ...ad.pratyantardashas])])) {
      const id = `${p.slug}|${x.key}`, s = savedHere.get(id), n = unsaved.get(id);
      if (s?.when > asked) { x.note = s.text; x.noteAt = s.at; }   // saved while the journal was on its way
      if (n) x.note = n.text;                                       // typed here and not saved yet: that is what the page shows
    }
    let pick = store.get(pickKey, null);
    if (!j.periods.some((md) => md.key === pick)) pick = (j.periods.find((md) => md.now) ?? j.periods[0]).key;
    const view = h('div');
    const strip = h('div', { class: 'subtabs jr-tabs' });
    const show = (key) => {
      pick = key;
      store.set(pickKey, key);
      [...strip.children].forEach((b) => b.classList.toggle('on', b.dataset.md === key));
      view.replaceChildren(mdCard(j.periods.find((md) => md.key === key)));
    };
    strip.append(...j.periods.map((md) => h('button', { 'data-md': md.key, onclick: () => show(md.key) },
      glyph(md.lord), ` ${md.lord} `, h('span', { class: 'jr-tabage' }, `${md.ageStart}–${md.ageEnd}`), md.now ? ' ●' : '')));
    strip.addEventListener('scroll', () => edgeFade(strip), { passive: true });
    // notes that wait for an answer or for the server, wherever in the journal they are
    const waiting = h('div', { class: 'jr-msg jr-waiting', role: 'status' });
    const reveal = (key) => {
      const [md, ad, pd] = key.split('/');
      if (ad) remember(`${md}/${ad}`, true);
      if (pd) remember(`${md}/${ad}#pds`, true);
      show(md);
      const box = view.querySelector(`[data-key="${key}"]`);
      box?.scrollIntoView({ block: 'center' });
      box?.focus({ preventScroll: true });
    };
    notesChanged = () => {
      const held = mine().filter((n) => n.clash || n.problem), left = [...leftBehind].filter((id) => id.startsWith(`${p.slug}|`)).map((id) => id.split('|')[1]);
      waiting.replaceChildren(
        ...(held.length ? ['Not saved yet: ', ...held.map((n) => btn(lords(n.key), () => reveal(n.key)))] : []),
        ...(left.length ? [h('div', {}, 'Typed in a window that was closed, and not saved: ', left.map((key) => btn(lords(key), () => tabJournal(pane, p, key))))] : []));
    };
    const save = h('button', {
      class: 'btn sm', onclick: async () => {
        try { downloadText(await apiText(`/api/profiles/${p.slug}/journal.md`), `${p.slug}-journal.md`); toast('Saved to Downloads'); }
        catch (e) { toast('Save failed: ' + e.message); }
      },
    }, 'Save .md');
    const rule = phone
      ? h('details', { class: 'legend-fold' }, h('summary', {}, 'How this is read'), h('p', { class: 'legend' }, j.rule))
      : h('p', { class: 'legend' }, j.rule);
    holder.replaceChildren(...[   // the DOM's own replaceChildren would print a null as text
      h('div', { class: 'card-toolbar jr-toolbar', style: 'margin:0 0 4px' }, h('h3', { style: 'margin:0' }, 'Dasha journal'), save),
      j.timeUnknown ? h('p', { class: 'warnnote' }, 'No birth time: the dashas are counted from noon, so their dates can be off by years. The houses, lordships and bindus are left out.') : null,
      waiting, strip, view, j.loose.length ? looseCard(j.loose) : null, rule].filter(Boolean));
    show(pick);
    notesChanged();
    if (at && !unsaved.has(`${p.slug}|${at}`) && j.loose.some((x) => x.key.split('@')[0] === at)) holder.querySelector('.jr-loose').scrollIntoView({ block: 'center' });   // its years moved
    else if (at) reveal(at);
    edgeFade(strip);
    strip.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }).catch((e) => holder.replaceChildren(h('p', { class: 'warnnote' }, e.message)));
}

// ————— EXPORT —————
function tabExport(pane, p) {
  const base = location.origin;
  const cast = S.cast;
  const allVargas = Object.keys(cast?.vedic?.vargas ?? {});
  let sel = new Set(store.get('cd-export-vargas', allVargas).filter((v) => allVargas.includes(v)));
  if (!sel.size) sel = new Set(allVargas);

  const birthLine = `${p.birth.date}${p.birth.timeUnknown ? ' · noon cast' : ' · ' + p.birth.time} · ${p.birth.place ?? ''} · ${p.birth.tz}`;
  const vargaParam = () => (sel.size === allVargas.length ? '' : `?vargas=${[...sel].join(',')}`);

  const IMG_FOR = {
    'atlas.md': `/api/profiles/${p.slug}/chart.svg?style=north&standalone=1`,
    'vedic.md': `/api/profiles/${p.slug}/chart.svg?style=north&standalone=1`,
    'year.md': `/api/profiles/${p.slug}/year.svg?standalone=1`,
    'tropical.md': `/api/profiles/${p.slug}/wheel.svg?standalone=1`,
    'solar-return.md': `/api/profiles/${p.slug}/solar-return.svg?standalone=1`,
    'human-design.md': `/api/profiles/${p.slug}/hd.svg?standalone=1`,
    'matrix.md': `/api/profiles/${p.slug}/matrix.svg?standalone=1`,
  };
  // the exports, grouped like the tabs. A comparison needs a second person
  // (?with=), and the choice is the one the comparing tab remembers.
  const GROUPS = [
    ['Everything', [['atlas.md', 'The full intake pack'], ['chart', 'Full JSON']]],
    ['Vedic', [
      ['vedic.md', 'Positions, vargas, dashas, strength, chara'],
      ['dashas.md', 'Vimshottari dasha timeline (with ages)'],
      ['year.md', 'Varshaphal — the annual chart, the one running now or any year', { year: 'year' }],
      ['transits.md', 'Transits on a date + Sade Sati', { date: 'on' }],
    ]],
    ['Tropical', [
      ['tropical.md', 'Natal positions'],
      ['solar-return.md', 'Solar return + profection, the one running now or any year', { year: 'year' }],
      ['synastry.md', 'Synastry', 'cd-syn'],
    ]],
    ['Human Design and Matrix', [['human-design.md', 'Human Design'], ['matrix.md', 'Matrix of Destiny']]],
    ['Journal', [['journal.md', 'Dasha journal, with your notes']]],
    ['Compatibility', [
      ['compatibility.md', 'Ashtakoota, Mangal dosha, and each in the other’s chart', 'cd-match'],
      ['compatibility/on.md', 'Both people on a date: dashas, transits, where they overlap', { pick: 'cd-match', date: 'date' }],
    ]],
  ];

  // a row's third field: a person picker's key, or { pick, date, year } — the
  // controls under the row choose who, which day or which year it exports
  const exportRow = ([v, label, extra]) => {
    const isVedic = v === 'vedic.md';
    const o = typeof extra === 'string' ? { pick: extra } : (extra ?? {});
    const update = () => { pathEl.textContent = pathOf(); };
    const picker = o.pick ? personPicker(p, o.pick, update) : null;
    const memo = (k) => `cd-export-${p.slug}-${v}-${k}`;
    const dateIn = o.date ? h('input', { type: 'date', value: store.get(memo('date'), localDay()), min: '1800-01-01', max: '2399-12-31' }) : null;
    dateIn?.addEventListener('change', () => { if (inYears(dateIn.value)) store.set(memo('date'), dateIn.value); update(); });
    const born = Number(String(p.birth?.date ?? '').slice(0, 4)) || new Date().getFullYear() - 80;
    const yearIn = o.year ? h('select', {}, h('option', { value: '' }, 'the one running now'),
      Array.from({ length: 100 }, (_, i) => born + 1 + i).map((y) => h('option', { value: String(y) }, String(y)))) : null;
    if (yearIn) { yearIn.value = store.get(memo('year'), ''); yearIn.addEventListener('change', () => { store.set(memo('year'), yearIn.value); update(); }); }
    const params = () => [
      picker ? `with=${picker.get()}` : null,
      dateIn?.value ? `${o.date}=${dateIn.value}` : null,
      yearIn?.value ? `${o.year}=${yearIn.value}` : null,
    ].filter(Boolean);
    const pathOf = () => `/api/profiles/${p.slug}/${v}${params().length ? `?${params().join('&')}` : ''}`;
    const urlOf = () => `${base}${pathOf()}${isVedic ? vargaParam() : ''}`;
    const when = () => dateIn?.value || yearIn?.value || '';
    const fnameBase = () => `${p.slug}${picker ? `-and-${picker.get()}` : ''}-${v.replace('.md', '').replace(/\//g, '-')}${when() ? `-${when()}` : ''}`;
    const heading = () => `${picker
      ? `${p.name} and ${S.profiles.find((x) => x.slug === picker.get())?.name ?? picker.get()} — ${label}`
      : `${p.name} — ${label}`}${when() ? ` · ${when()}` : ''}`;
    const imgOf = () => (IMG_FOR[v] ? `${IMG_FOR[v]}${yearIn?.value ? `&year=${yearIn.value}` : ''}` : null);
    const pathEl = h('span', { class: 'path' }, pathOf());
    const off = picker && !picker.get() ? { disabled: '' } : {};
    // Open and the path are for the desk and its agents; a phone shows the
    // label beside Copy, Save and PDF joined into one control
    const row = h('div', { class: 'export-row' },
      h('span', { class: 'export-label' }, label),
      pathEl,
      h('span', { class: 'export-actions' },
        h('button', { class: 'btn sm open', ...off, onclick: () => window.open(urlOf(), '_blank') }, 'Open'),
        h('button', {
          class: 'btn sm', ...off, onclick: async () => {
            try { await navigator.clipboard.writeText(await apiText(urlOf())); toast('Copied'); }
            catch (e) { toast(`Copy failed: ${e.message}`, 4000); }
          },
        }, 'Copy'),
        h('button', {
          class: 'btn sm', ...off, title: 'Download the .md file', onclick: async () => {
            try {
              downloadText(await apiText(urlOf()), v === 'chart' ? `${fnameBase()}.json` : `${fnameBase()}.md`, v === 'chart' ? 'application/json' : 'text/markdown');
              toast('Saved');
            } catch (e) { toast(`Save failed: ${e.message}`, 4000); }
          },
        }, 'Save'),
        v === 'chart' ? null : h('button', {
          class: 'btn sm', ...off, title: 'Download as PDF', onclick: () =>
            exportPDF(urlOf(), imgOf(), `${fnameBase()}.pdf`, [heading(), birthLine, `Chart Desk · ${new Date().toISOString().slice(0, 10)}`])
              .catch((e) => toast(`PDF failed: ${e.message}`, 4000)),
        }, 'PDF')),
    );
    const controls = [
      picker ? (picker.get() ? picker.el : h('span', { class: 'legend', style: 'margin:0' }, 'Add a second person to compare charts.')) : null,
      dateIn ? h('label', { class: 'scope-field' }, h('span', {}, 'Date'), dateIn) : null,
      yearIn ? h('label', { class: 'scope-field' }, h('span', {}, 'Year'), yearIn) : null,
    ].filter(Boolean);
    if (controls.length) return h('div', {}, row, h('div', { class: 'export-sub' }, controls));
    if (!isVedic) return row;
    // the varga picker sits under the Vedic row; on a phone it starts folded
    const chips = h('div', { class: 'varga-pick' });
    const summary = h('summary', {});
    const redraw = () => {
      summary.textContent = `charts in the export: ${sel.size === allVargas.length ? `all ${allVargas.length}`
        : sel.size > 6 ? `${sel.size} of ${allVargas.length}` : [...sel].join(' ')}`;
      chips.replaceChildren(
        h('button', { class: 'btn sm ghost', onclick: () => { sel = new Set(allVargas); persist(); } }, 'All'),
        h('button', { class: 'btn sm ghost', onclick: () => { sel = new Set(['D1']); persist(); } }, 'None'),
        ...allVargas.map((dn) => h('button', {
          class: 'pill' + (sel.has(dn) ? ' on' : ''),
          onclick: () => { sel.has(dn) && sel.size > 1 ? sel.delete(dn) : sel.add(dn); persist(); },
        }, dn)));
    };
    const persist = () => { store.set('cd-export-vargas', [...sel]); redraw(); };
    redraw();
    return h('div', {}, row, h('details', {
      class: 'varga-details', ...(matchMedia('(max-width: 760px)').matches ? {} : { open: '' }),
    }, summary, chips));
  };

  // chart images, grouped the same way
  const IMG_GROUPS = [
    ['Vedic', [['North D1', 'chart.svg?style=north', 'd1-north'], ['South D1', 'chart.svg?style=south', 'd1-south'],
      ['North D9', 'chart.svg?style=north&varga=9', 'd9-north'], ['Year chart', 'year.svg', 'year']]],
    ['Tropical', [['Natal wheel', 'wheel.svg', 'wheel'], ['Solar return', 'solar-return.svg', 'solar-return']]],
    ['Human Design and Matrix', [['Bodygraph', 'hd.svg', 'bodygraph'], ['Octagram', 'matrix.svg', 'matrix']]],
  ];
  const imgUrl = (path) => `/api/profiles/${p.slug}/${path}${path.includes('?') ? '&' : '?'}standalone=1`;
  pane.replaceChildren(
    h('div', { style: 'max-width:860px' },
      GROUPS.map(([title, rows]) => h('section', { class: 'export-group' },
        h('h3', {}, title), h('div', { class: 'export-list' }, rows.map(exportRow)))),
      h('section', { class: 'export-group' }, h('h3', {}, 'Chart images — save as PNG'),
        h('div', { class: 'export-list' }, IMG_GROUPS.map(([label, imgs]) => h('div', { class: 'export-row img-row' },
          h('span', { class: 'export-label' }, label),
          h('span', { class: 'img-btns' }, imgs.map(([name, path, fn]) => h('button', {
            class: 'btn sm', onclick: () => downloadPNGFromUrl(imgUrl(path), `${p.slug}-${fn}.png`),
          }, `${name} ⤓`))))))),
      h('div', { class: 'card agents-card' },
        h('h3', {}, 'For agents'),
        h('p', { class: 'md-note' }, 'Point any Claude / Codex / agent session at:'),
        h('pre', { class: 'codeblock' },
          `curl -s ${base}/api/profiles/${p.slug}/atlas.md\n` +
          `curl -s ${base}/llms.txt   # the full API`)),
    ),
  );
}

// ————— settings —————
async function settingsModal() {
  const health = await api('/api/health').catch(() => ({}));
  const cats = [...S.cats].sort((a, b) => a.order - b.order);
  const rowsWrap = h('div', { style: 'display:grid;gap:6px' });
  const drawCats = () => {
    rowsWrap.replaceChildren(...cats.map((c, i) => {
      const inp = h('input', { type: 'text', value: c.label, style: 'flex:1;min-width:0' });
      inp.addEventListener('input', () => { c.label = inp.value; });
      return h('div', { style: 'display:flex;gap:6px;align-items:center' },
        h('span', { class: 'mono', style: 'font-size:10px;color:var(--ink-3);width:14px' }, String(i + 1)),
        inp,
        h('button', { class: 'btn sm', title: 'Move up', onclick: () => { if (i > 0) { [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]]; drawCats(); } } }, '↑'),
        h('button', { class: 'btn sm', title: 'Move down', onclick: () => { if (i < cats.length - 1) { [cats[i + 1], cats[i]] = [cats[i], cats[i + 1]]; drawCats(); } } }, '↓'),
        h('button', {
          class: 'btn sm danger', title: 'Remove section (people fall back to Uncategorized)',
          onclick: () => {
            const n = S.profiles.filter((p) => p.category === c.key).length;
            if (n && !confirm(`"${c.label}" holds ${n} ${n === 1 ? 'person' : 'people'} — they'll show under Uncategorized. Remove the section?`)) return;
            cats.splice(i, 1);
            drawCats();
          },
        }, '✕'),
      );
    }));
  };
  drawCats();
  const themeSel = h('select', {},
    ['light', 'dark'].map((t) => h('option', { value: t, ...(document.documentElement.dataset.theme === t ? { selected: '' } : {}) }, cap(t))));
  const styleSel = h('select', {},
    [['north', 'North ◇ (diamond)'], ['south', 'South ▦ (square)']].map(([v, l]) =>
      h('option', { value: v, ...(store.get('cd-chart-style', 'north') === v ? { selected: '' } : {}) }, l)));
  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) modal.remove(); } },
    h('div', { class: 'modal' },
      h('h3', {}, 'Settings'),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Theme'), themeSel),
        h('div', { class: 'field' }, h('label', {}, 'Default chart style'), styleSel)),
      h('div', { class: 'field' }, h('label', {}, 'Sections (rename · reorder · remove)'), rowsWrap,
        h('div', { class: 'hint' }, 'New sections: the “+ section” button at the bottom of the sidebar.')),
      h('div', { class: 'field' }, h('label', {}, 'About'),
        h('p', { class: 'md-note', style: 'margin:0' },
          `Chart Desk v${health.version ?? '?'} · ${health.profiles ?? '?'} profiles · astronomy-engine (MIT)`, h('br'),
          'Reach it from another device over your own network (e.g. a Tailscale tailnet) — the server listens on port 4700.', h('br'),
          h('a', { href: '/llms.txt', target: '_blank', class: 'mono', style: 'font-size:11px' }, '/llms.txt — the API, for agents'))),
      h('div', { class: 'modal-foot' },
        h('div', { class: 'right' },
          h('button', { class: 'btn', onclick: () => modal.remove() }, 'Cancel'),
          h('button', {
            class: 'btn primary', onclick: async () => {
              document.documentElement.dataset.theme = themeSel.value;
              keep('cd-theme', themeSel.value);
              store.set('cd-chart-style', styleSel.value);
              try {
                S.cats = await api('/api/categories', {
                  method: 'PUT', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(cats.map((c, i) => ({ ...c, label: c.label.trim() || c.key, order: i + 1 }))),
                });
                renderSidebar();
                modal.remove();
                toast('Saved');
              } catch (e) { toast(e.message); }
            },
          }, 'Save'))),
    ));
  $('#modal-root').append(modal);
}

// ————— person modal (new/edit) —————
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Day / month / year, as three plain fields.
 *
 * `<input type="date">` is the wrong control for this app. Its picker steps one
 * month at a time, so reaching a 1990 birthday is ~430 clicks with no way to
 * jump to a year, and its segmented typing fights you on the way. Naming the
 * month also retires the DD/MM vs MM/DD ambiguity, which on birth data is worth
 * removing on its own.
 *
 * Returns { el, value } — `value` reads/writes ISO `YYYY-MM-DD`, so callers and
 * the API see exactly what the native input used to give them.
 */
function dateField(initial = '') {
  const [y0 = '', m0 = '', d0 = ''] = (initial || '').split('-');
  const num = (cls, ph, len, val) => h('input', {
    type: 'text', inputmode: 'numeric', maxlength: String(len),
    class: cls, placeholder: ph, value: val, autocomplete: 'off',
  });
  const day = num('dnum', 'DD', 2, d0);
  const year = num('dnum', 'YYYY', 4, y0);
  const mon = h('select', {},
    h('option', { value: '' }, 'Month'),
    MONTH_NAMES.map((n, i) => {
      const v = String(i + 1).padStart(2, '0');
      return h('option', { value: v, ...(m0 === v ? { selected: '' } : {}) }, n);
    }));
  const el = h('div', { class: 'dfield' }, day, mon, year);

  for (const inp of [day, year]) {
    inp.addEventListener('input', () => {
      inp.value = inp.value.replace(/\D/g, '').slice(0, inp.maxLength);
    });
  }
  const iso = () => {
    const y = year.value; const m = mon.value;
    const d = day.value.padStart(2, '0');
    if (y.length !== 4 || !m || !+d) return '';
    if (+d > new Date(+y, +m, 0).getDate()) return '';   // 31 Feb, 31 Apr, …
    return `${y}-${m}-${d}`;
  };

  // Flag an impossible day rather than rewriting it. Clamping looks tidy and is
  // a trap: it silently rounds 29 Feb 1992 — a real birthday — down to the 28th,
  // and it fires while the year is still half-typed, so it cannot even know the
  // month's length yet. Never quietly edit someone's birth date.
  const note = h('p', { class: 'hint dfield-bad', style: 'display:none' });
  const check = () => {
    const partYear = year.value.length > 0 && year.value.length < 4;
    const filled = day.value && mon.value && year.value.length === 4;
    const bad = partYear || (filled && !iso());
    day.classList.toggle('bad', !!(filled && !iso()));
    year.classList.toggle('bad', partYear);
    note.style.display = bad ? '' : 'none';
    if (partYear) {
      // previously silent: the box read "199", iso() returned '', and Save
      // reported "Date of birth is required" with a year plainly on screen.
      note.textContent = 'Year needs all four digits.';
    } else if (bad) {
      note.textContent = `${MONTH_NAMES[+mon.value - 1]} ${year.value} only has `
        + `${new Date(+year.value, +mon.value, 0).getDate()} days.`;
    }
  };
  // Paste a whole date into any of the three boxes and it distributes.
  // Without this the field corrupts data silently: WebKit truncates a paste to
  // maxlength BEFORE the input event fires, so pasting "1990-05-12" into the day
  // box left "19" — and the two-character auto-advance below then moved focus off
  // the box that had just lost the rest. You got 1990-05-19: a real date, wrong
  // day, nothing to flag. Order is day-first (DD.MM.YYYY)
  // except for the unambiguous ISO YYYY-MM-DD.
  let pasting = false;
  const WHOLE_DATE = [
    { re: /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/, order: ['y', 'm', 'd'] },
    { re: /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/, order: ['d', 'm', 'y'] },
  ];
  el.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData)?.getData('text')?.trim();
    if (!text) return;
    for (const { re, order } of WHOLE_DATE) {
      const m = re.exec(text);
      if (!m) continue;
      const got = {};
      order.forEach((k, i) => { got[k] = m[i + 1]; });
      if (+got.m < 1 || +got.m > 12) return;          // not a date we understand
      e.preventDefault();
      day.value = got.d.padStart(2, '0');
      mon.value = got.m.padStart(2, '0');
      year.value = got.y;
      check();
      return;
    }
    // A fragment rather than a whole date: let it land, but the truncation trap
    // is the auto-advance, so suppress that for this one input event.
    pasting = true;
    setTimeout(() => { pasting = false; }, 0);
  });

  day.addEventListener('input', () => {
    if (!pasting && day.value.length === 2) mon.focus();
  });
  day.addEventListener('blur', () => {
    if (day.value) day.value = day.value.padStart(2, '0');
    check();
  });
  mon.addEventListener('change', () => { check(); if (!year.value) year.focus(); });
  year.addEventListener('input', check);
  year.addEventListener('blur', check);

  return {
    el: h('div', {}, el, note),
    get value() { return iso(); },
    focus: () => day.focus(),
  };
}

async function personModal(existing = null) {
  S.avatarOpts ??= await api('/api/avatar-options');
  if (existing) existing = await api(`/api/profiles/${existing.slug}`).catch(() => existing);   // as it is now: this page may have been open for days
  if (dialogs.childElementCount) return;   // a second press, while it was on its way
  const isNew = !existing;
  const st = {
    name: existing?.name ?? '', category: existing?.category ?? 'circle',
    date: existing?.birth?.date ?? '', time: existing?.birth?.time ?? '',
    timeUnknown: existing?.birth?.timeUnknown ?? false,
    lat: existing?.birth?.lat, lon: existing?.birth?.lon,
    tz: existing?.birth?.tz, place: existing?.birth?.place ?? '',
    notes: existing?.notes ?? '', tags: existing?.tags ?? [], gender: existing?.gender ?? '',
    avatar: { ...(existing?.avatar ?? { color: S.avatarOpts.colors[0], glyph: null, shape: 'circle' }) },
  };

  const preview = h('span');
  const redrawPreview = () => {
    preview.replaceChildren(avatarSVG({ name: st.name || '?', avatar: st.avatar }, 44));
  };

  const cityInput = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Type a city… (English name)', value: st.place });
  const cityList = h('div', { class: 'city-list', style: 'display:none' });
  const cityOk = h('div', { class: 'city-ok', style: st.tz ? '' : 'display:none' }, st.tz ? `${st.lat}, ${st.lon} · ${st.tz}` : '');
  let cityT = null;
  cityInput.addEventListener('input', () => {
    st.place = cityInput.value; st.lat = undefined; st.lon = undefined; st.tz = undefined;
    cityOk.style.display = 'none';
    clearTimeout(cityT);
    if (cityInput.value.trim().length < 2) { cityList.style.display = 'none'; return; }
    cityT = setTimeout(async () => {
      const hits = await api(`/api/cities?q=${encodeURIComponent(cityInput.value.trim())}`);
      cityList.replaceChildren(...hits.map((c) => h('button', {
        onclick: () => {
          st.place = placeLabel(c); st.lat = c.lat; st.lon = c.lon; st.tz = c.tz;
          cityInput.value = st.place;
          cityOk.textContent = `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)} · ${c.tz}`;
          cityOk.style.display = '';
          cityList.style.display = 'none';
        },
      }, h('span', {}, c.name), h('span', { class: 'cc' }, placeRegion(c)))));
      cityList.style.display = hits.length ? '' : 'none';
    }, 180);
  });

  // manual coordinates — for places under the index's population cut
  const manLat = h('input', { type: 'text', inputmode: 'decimal', placeholder: '40.7128', style: 'width:90px' });
  const manLon = h('input', { type: 'text', inputmode: 'decimal', placeholder: '-74.0060', style: 'width:90px' });
  const manTz = h('input', { type: 'text', placeholder: 'America/New_York', style: 'flex:1;min-width:120px' });
  const manRow = h('div', { style: 'display:none;gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center' }, manLat, manLon, manTz,
    h('button', {
      class: 'btn sm', onclick: () => {
        const lat = Number(manLat.value), lon = Number(manLon.value), tz = manTz.value.trim();
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast('Latitude/longitude out of range'); return; }
        try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { toast('Unknown time zone — use an IANA name like America/New_York'); return; }
        st.lat = lat; st.lon = lon; st.tz = tz;
        st.place = cityInput.value.trim() || `${lat}, ${lon}`;
        cityOk.textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)} · ${tz} (manual)`;
        cityOk.style.display = '';
        toast('Coordinates set');
      },
    }, 'Set'));
  const manToggle = h('button', {
    class: 'btn sm ghost', style: 'margin-top:6px',
    onclick: () => { manRow.style.display = manRow.style.display === 'none' ? 'flex' : 'none'; },
  }, 'enter coordinates manually');

  const timeInput = h('input', { type: 'time', value: st.time ?? '' });
  const unknownChk = h('input', { type: 'checkbox' });
  unknownChk.checked = st.timeUnknown;
  unknownChk.addEventListener('change', () => {
    st.timeUnknown = unknownChk.checked;
    timeInput.disabled = st.timeUnknown;
  });
  timeInput.disabled = st.timeUnknown;

  const nameInput = h('input', { type: 'text', value: st.name, placeholder: 'Full name' });
  nameInput.addEventListener('input', () => { st.name = nameInput.value; redrawPreview(); });

  const catSel = h('select', {}, S.cats.map((c) =>
    h('option', { value: c.key, ...(c.key === st.category ? { selected: '' } : {}) }, c.label)));
  catSel.addEventListener('change', () => { st.category = catSel.value; });

  const dateInput = dateField(st.date);
  const notesInput = h('textarea', { rows: '2' }, st.notes);
  // gender: read where a method scores by role (Ashtakoota's groom and bride)
  const genderSel = h('select', {}, [['', 'Not set'], ['female', 'Woman'], ['male', 'Man'], ['nonbinary', 'Non-binary']].map(([v, l]) =>
    h('option', { value: v, ...(v === st.gender ? { selected: '' } : {}) }, l)));
  genderSel.addEventListener('change', () => { st.gender = genderSel.value; });

  // tags: every tag already in use is a toggle, and a new one is typed once; all
  // are kept lowercase and single-spaced, so "Family" and "family" stay one tag.
  // The first one is the folder they sit in: it wears the small folder
  st.tags = [...new Set(st.tags.map(normTag).filter(Boolean))];
  const knownTags = [...new Set([...S.profiles.flatMap((x) => x.tags ?? []).map(normTag), ...st.tags])].filter(Boolean).sort();
  const tagPick = h('div', { class: 'tag-pick' });
  const newTag = h('input', { type: 'text', placeholder: 'new tag', enterkeyhint: 'done', autocomplete: 'off' });
  const drawTags = () => tagPick.replaceChildren(
    ...knownTags.map((t) => h('button', {
      type: 'button', class: 'pill' + (st.tags.includes(t) ? ' on' : ''),
      onclick: () => { st.tags = st.tags.includes(t) ? st.tags.filter((x) => x !== t) : [...st.tags, t]; drawTags(); },
    }, t === folderOf(st) ? folderIcon(null, false) : null, t)),
    newTag);
  const addTag = () => {
    const t = normTag(newTag.value);
    newTag.value = '';
    if (!t) return;
    if (!knownTags.includes(t)) { knownTags.push(t); knownTags.sort(); }
    if (!st.tags.includes(t)) st.tags.push(t);
    drawTags();
    newTag.focus();
  };
  newTag.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } });
  drawTags();

  const swatches = h('div', { class: 'swatches' }, S.avatarOpts.colors.map((c) =>
    h('button', {
      class: 'swatch' + (st.avatar.color === c ? ' on' : ''), style: `background:${c}`,
      onclick: (e) => {
        st.avatar.color = c;
        [...swatches.children].forEach((b) => b.classList.toggle('on', b === e.target));
        redrawPreview();
      },
    })));
  const glyphs = h('div', { class: 'glyphs' },
    h('button', {
      class: 'glyphbtn' + (!st.avatar.glyph ? ' on' : ''), title: 'Initials',
      onclick: (e) => { st.avatar.glyph = null; markGlyph(e.target); },
    }, 'Aa'),
    S.avatarOpts.glyphs.map((g) => h('button', {
      class: 'glyphbtn' + (st.avatar.glyph === g ? ' on' : ''),
      onclick: (e) => { st.avatar.glyph = g; markGlyph(e.target); },
    }, g)));
  const markGlyph = (btn) => { [...glyphs.children].forEach((b) => b.classList.toggle('on', b === btn)); redrawPreview(); };
  const shapes = h('div', { class: 'glyphs' }, ['circle', 'squircle', 'diamond', 'hex'].map((s) =>
    h('button', {
      class: 'glyphbtn' + (st.avatar.shape === s ? ' on' : ''), title: s,
      onclick: (e) => {
        st.avatar.shape = s;
        [...shapes.children].forEach((b) => b.classList.toggle('on', b === e.target));
        redrawPreview();
      },
    }, { circle: '●', squircle: '▢', diamond: '◆', hex: '⬡' }[s])));
  const INKS = ['#ffffff', '#1c1b22', '#F5E9D2', '#F1C40F', '#BFD7F2', '#F7C7DA'];
  st.avatar.ink ??= '#ffffff';
  const inks = h('div', { class: 'swatches' }, INKS.map((c) =>
    h('button', {
      class: 'swatch ink' + (st.avatar.ink === c ? ' on' : ''), style: `background:${c}`, title: 'Symbol color',
      onclick: (e) => {
        st.avatar.ink = c;
        [...inks.children].forEach((b) => b.classList.toggle('on', b === e.target));
        redrawPreview();
      },
    })));

  redrawPreview();

  // what the form holds, in the pieces that belong together
  const pieces = () => {
    st.notes = notesInput.value; st.date = dateInput.value; st.time = timeInput.value;
    return [
      { name: st.name.trim() }, { gender: st.gender || null }, { category: st.category }, { tags: st.tags }, { avatar: st.avatar }, { notes: st.notes },
      { birth: { date: st.date } },
      { birth: { time: st.timeUnknown ? null : (st.time || null), timeUnknown: st.timeUnknown || !st.time } },
      { birth: { lat: st.lat, lon: st.lon, tz: st.tz, place: st.place } },
    ].map((x) => JSON.stringify(x));
  };
  const opened = pieces();
  const changed = () => pieces().filter((x, i) => x !== opened[i]);

  const err = h('p', { class: 'warnnote', style: 'display:none' });
  const say = (text) => { err.textContent = text; err.style.display = ''; err.scrollIntoView({ block: 'nearest' }); };
  // a press beside the form is easy to do by accident: with something typed it only says so
  const leave = () => { if (changed().length || newTag.value.trim()) say('Not saved yet. Save it, or press Cancel to close without saving.'); else close(); };
  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) leave(); } },
    h('div', { class: 'modal' },
      h('h3', {}, isNew ? 'New person' : `Edit — ${existing.name}`),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Name'), nameInput),
        h('div', { class: 'field' }, h('label', {}, 'Gender'), genderSel),
      ),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Section'), catSel),
        h('div', { class: 'field' }, h('label', {}, 'Date of birth'), dateInput.el),
      ),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Time (24h, local)'), timeInput,
          h('div', { class: 'check', style: 'margin-top:6px' }, unknownChk, 'Time unknown → noon cast')),
        h('div', { class: 'field' }, h('label', {}, 'Place of birth'),
          h('div', { class: 'city-box' }, cityInput, cityList), cityOk, manToggle, manRow),
      ),
      h('div', { class: 'field' }, h('label', {}, 'Tags'), tagPick,
        h('div', { class: 'hint' }, 'The first tag is the folder in the sidebar. “family/cousins” is a folder inside Family.')),
      h('div', { class: 'field' }, h('label', {}, 'Avatar'),
        h('div', { class: 'avatar-preview' }, preview,
          h('div', { style: 'flex:1;display:grid;gap:9px' },
            h('div', { class: 'av-group' }, h('span', { class: 'av-label' }, 'Background'), swatches),
            h('div', { class: 'av-group' }, h('span', { class: 'av-label' }, 'Symbol'), glyphs),
            h('div', { class: 'av-group' }, h('span', { class: 'av-label' }, 'Symbol color'), inks),
            h('div', { class: 'av-group' }, h('span', { class: 'av-label' }, 'Shape'), shapes)),
        ),
      ),
      h('div', { class: 'field' }, h('label', {}, 'Notes'), notesInput),
      err,
      h('div', { class: 'modal-foot' },
        isNew ? null : h('button', { class: 'btn danger', onclick: async () => { if (await removePerson(existing.slug)) close(); } }, 'Remove'),
        h('div', { class: 'right' },
          h('button', { class: 'btn', onclick: () => close() }, 'Cancel'),
          h('button', {
            class: 'btn primary', onclick: async () => {
              try {
                if (newTag.value.trim()) addTag();   // a tag typed but not yet added still counts
                // only what was changed here: the rest may have been corrected on the phone since this form opened
                const body = {};
                for (const x of (isNew ? pieces() : changed()).map((s) => JSON.parse(s))) Object.assign(body, x, x.birth && { birth: { ...body.birth, ...x.birth } });
                if (!st.name.trim()) throw new Error('Name is required.');
                if (!st.date) throw new Error('Date of birth is required.');
                if (st.lat === undefined || !st.tz) throw new Error('Pick the birth place from the list.');
                const saved = isNew
                  ? await api('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
                  : await api(`/api/profiles/${existing.slug}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                close();
                closeSide();                // on a phone the form was opened from there
                await loadProfiles();
                if (S.castSlug === saved.slug) S.cast = null;   // birth data may have changed — force a recast (the showProfile cache is keyed on slug only)
                const theirs = isNew || S.sel === saved.slug;   // edited from the sidebar's menu, the page that is open stays, drawn with what changed
                if (theirs) location.hash = `#/p/${saved.slug}/vedic`;
                if (theirs || S.sel) route(); else redrawHome();
                toast(isNew ? 'Person added' : 'Saved');
              } catch (ex) { say(ex.message); }
            },
          }, isNew ? 'Add & cast' : 'Save'),
        ),
      ),
    ),
  );
  const close = () => modal.remove();
  $('#modal-root').append(modal);
  nameInput.focus();
}

// ————— quick cast (no save) —————
async function castModal() {
  const st = { lat: undefined, lon: undefined, tz: undefined, place: '' };
  const cityInput = h('input', { type: 'text', autocomplete: 'off', placeholder: 'City…' });
  const cityList = h('div', { class: 'city-list', style: 'display:none' });
  const cityOk = h('div', { class: 'city-ok', style: 'display:none' });
  let t = null;
  cityInput.addEventListener('input', () => {
    st.lat = undefined; st.tz = undefined;
    cityOk.style.display = 'none';
    clearTimeout(t);
    if (cityInput.value.trim().length < 2) { cityList.style.display = 'none'; return; }
    t = setTimeout(async () => {
      const hits = await api(`/api/cities?q=${encodeURIComponent(cityInput.value.trim())}`);
      cityList.replaceChildren(...hits.map((c) => h('button', {
        onclick: () => {
          st.place = placeLabel(c); st.lat = c.lat; st.lon = c.lon; st.tz = c.tz;
          cityInput.value = st.place;
          cityOk.textContent = `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)} · ${c.tz}`;
          cityOk.style.display = ''; cityList.style.display = 'none';
        },
      }, h('span', {}, c.name), h('span', { class: 'cc' }, placeRegion(c)))));
      cityList.style.display = hits.length ? '' : 'none';
    }, 180);
  });
  const dateI = dateField();
  const timeI = h('input', { type: 'time' });
  const err = h('p', { class: 'warnnote', style: 'display:none' });
  const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) modal.remove(); } },
    h('div', { class: 'modal' },
      h('h3', {}, 'Quick cast — nothing saved'),
      h('div', { class: 'row2' },
        h('div', { class: 'field' }, h('label', {}, 'Date'), dateI.el),
        h('div', { class: 'field' }, h('label', {}, 'Time (blank = noon)'), timeI),
      ),
      h('div', { class: 'field' }, h('label', {}, 'Place'), h('div', { class: 'city-box' }, cityInput, cityList), cityOk),
      err,
      h('div', { class: 'modal-foot' },
        h('div', { class: 'right' },
          h('button', { class: 'btn', onclick: () => modal.remove() }, 'Cancel'),
          h('button', {
            class: 'btn primary', onclick: () => {
              if (!dateI.value || st.lat === undefined) { err.textContent = 'Date + a picked place are required.'; err.style.display = ''; return; }
              const q = new URLSearchParams({ date: dateI.value, lat: st.lat, lon: st.lon, tz: st.tz, place: st.place });
              if (timeI.value) q.set('time', timeI.value);
              window.open(`/api/cast/atlas.md?${q}`, '_blank');
            },
          }, 'Cast → atlas.md'),
        ),
      ),
    ),
  );
  $('#modal-root').append(modal);
}

// ————— chrome —————
// on paper the light theme, whatever the screen shows
let screenTheme = 'light';
window.addEventListener('beforeprint', () => { screenTheme = document.documentElement.dataset.theme; document.documentElement.dataset.theme = 'light'; });
window.addEventListener('afterprint', () => { document.documentElement.dataset.theme = screenTheme; });
$('#newbtn').addEventListener('click', () => personModal());
$('#castbtn').addEventListener('click', () => castModal());
$('#filter').addEventListener('input', (e) => { S.filter = e.target.value; renderSidebar(); });
$('#themebtn').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = cur;
  keep('cd-theme', cur);
});
$('#menubtn').addEventListener('click', () => $('#side').classList.toggle('open'));
const closeSide = () => $('#side').classList.remove('open');
$('#side-scrim').addEventListener('click', closeSide);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSide(); });
// The sidebar tucks away, so a page fills the window: the button by the title, or ⌘\
// (Ctrl+\ elsewhere). Remembered per device; index.html applies it before paint.
// On a phone-width window the same keys open and close the drawer instead.
const MAC_KEYS = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function syncSideBtn() {
  const hidden = document.documentElement.dataset.side === 'hidden';
  const what = hidden ? 'Show the sidebar' : 'Hide the sidebar';
  const b = $('#sidebtn');
  b.setAttribute('aria-expanded', String(!hidden));
  b.setAttribute('aria-label', what);
  b.title = `${what} (${MAC_KEYS ? '⌘' : 'Ctrl+'}\\)`;
}
function toggleSide() {
  const root = document.documentElement;
  if (matchMedia('(max-width: 760px)').matches) { $('#side').classList.toggle('open'); return; }
  const hide = root.dataset.side !== 'hidden';
  if (hide) root.dataset.side = 'hidden'; else delete root.dataset.side;
  keep('cd-side', hide ? 'hidden' : null);
  syncSideBtn();
}
$('#sidebtn').addEventListener('click', toggleSide);
document.addEventListener('keydown', (e) => {
  if (!(MAC_KEYS ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey) return;
  if (e.code !== 'Backslash' && e.key !== '\\') return;
  e.preventDefault();
  toggleSide();
});
syncSideBtn();
$('#settingsbtn').addEventListener('click', () => settingsModal());
$('#importbtn').addEventListener('click', () => importModal());
$('#skylink').addEventListener('click', () => {
  location.hash = '#/sky';
  $('#side').classList.remove('open');
});
$('#calclink').addEventListener('click', () => {
  location.hash = '#/calc';
  $('#side').classList.remove('open');
});
$('#dashlink').addEventListener('click', () => {
  location.hash = '';
  $('#side').classList.remove('open');
  route();
});

// boot
await loadProfiles();
route();
