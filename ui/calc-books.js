// ============================================================
// Books & notes: the last tab of the Calculator's saved page, where a person
// adds what the search can read besides the dictionary.
//
// A file is sent to the server, which keeps a copy; a folder stays where it is
// and is read from there (lib/gematria/books.mjs). While the server reads, this
// asks how far it is. Whatever comes out of a file (a title, an author, a name)
// goes on the page as text, never as markup.
//
// calc.js loads it the first time the tab is opened.
// ============================================================
const LIBRARY = '/api/gematria/library';
const POLL_MS = 700, RETRY_MS = 3000;
const FOLD = 12;   // a longer list shows its first ones, and a button for the rest
const TEXT = /\.(md|markdown|txt)$/i, BOOK = /\.(pdf|epub)$/i;
const ACCEPT = '.pdf,.epub,.md,.markdown,.txt,application/pdf,application/epub+zip,text/markdown,text/plain';
const PATH_TIP = /Mac/.test(navigator.platform) ? ' To copy a folder’s path: right-click it in Finder, hold Option and choose Copy as Pathname.'
  : /Win/.test(navigator.platform) ? ' To copy a folder’s path: right-click it, holding Shift on older versions of Windows, and choose Copy as path.' : '';
const clock = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

let view = null;      // the tab as it is on the page now: { root, load, draw, api }
// files on their way to the server; kept here and not in the tab, so they go on while another page is open
const queue = [];
let sending = null;   // { at, of, name }
let refused = [];     // what couldn't be added the last time: { name, why }
let limits = null;    // megabytes a file: { book, text }

async function send(file, api) {
  const text = TEXT.test(file.name);
  if (!text && !BOOK.test(file.name)) throw new Error('Only PDF, EPUB, Markdown and plain text files can be read.');
  const most = limits?.[text ? 'text' : 'book'];
  if (file.size > most * 1e6) throw new Error(`It’s over ${most} MB, the most a ${text ? 'text file' : 'book'} can be.`);   // before it travels: a browser may miss the server's answer
  try {
    await api(`${LIBRARY}/files?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  } catch (e) {
    throw e instanceof TypeError ? new Error('It couldn’t be sent. Check that the file opens and that Chart Desk is running, then add it again.') : e;
  }
}
async function addFiles(files, turnedAway, api) {
  if (!sending) refused = [];
  refused.push(...turnedAway);
  queue.push(...files);
  if (sending) sending.of += files.length;
  else if (files.length) {
    sending = { at: 0, of: files.length, name: '' };
    while (queue.length) {
      const file = queue.shift();
      Object.assign(sending, { at: sending.at + 1, name: file.name });
      view?.draw();
      try { await send(file, api); } catch (e) { refused.push({ name: file.name, why: e.message }); }
      view?.load();
    }
    sending = null;
  }
  view?.draw();
}

// dropped anywhere on the page while the tab is open
const carriesFiles = (e) => view?.root.isConnected && e.dataTransfer?.types.includes('Files');
document.addEventListener('dragover', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  view.root.classList.add('dropping');
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) view?.root.classList.remove('dropping'); });
document.addEventListener('drop', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  view.root.classList.remove('dropping');
  const files = [], folders = [];
  for (const item of e.dataTransfer.items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) folders.push({ name: entry.name, why: 'That’s a folder. Paste its path below, so it can be read where it is.' });   // a page never learns a dropped folder's path
    else files.push(item.getAsFile());
  }
  addFiles(files.filter(Boolean), folders, view.api);
});

/** Draws the tab into `box`. counted(n) hears how many files and folders there are */
export function openBooks(box, { h, fill, api, toast, fmt, counted }) {
  let state = null, asked = 0, timer = null, drawn = '';
  const unfolded = new Set();
  const plural = (n, one) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;

  const fileIn = h('input', { type: 'file', multiple: '', accept: ACCEPT, hidden: '' });
  fileIn.addEventListener('change', () => { const files = [...fileIn.files]; fileIn.value = ''; addFiles(files, [], api); });
  const pathIn = h('input', { type: 'text', class: 'calc-books-path', placeholder: '~/Documents/My Vault', 'aria-label': 'A folder’s path', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const pathErr = h('p', { class: 'warnnote', role: 'alert', hidden: '' });
  const refusals = h('div', { role: 'status' });
  const status = h('p', { class: 'calc-books-line', role: 'status' });
  const again = h('button', { class: 'btn sm', title: 'Picks up what is new or changed since the last time', onclick: () => act(() => api(`${LIBRARY}/read`, { method: 'POST' })) }, 'Read again');
  const bar = h('div', { class: 'calc-books-status', hidden: '' }, status, again);
  const lists = h('div');
  const root = h('div', { class: 'calc-books', tabindex: '-1' },
    h('div', { class: 'card calc-books-add' },
      h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Add your own books and notes')),
      h('p', { class: 'md-note' }, 'Search phrases and Find completions look through what you add here, and every hit names the book and the chapter or page.'),
      h('p', { class: 'md-note' }, 'What they find is short: up to eight words between two punctuation marks. A longer run of words is left out, so not every word in a book turns up.'),
      h('div', { class: 'calc-books-row' },
        h('button', { class: 'btn primary', onclick: () => fileIn.click() }, 'Add files'), fileIn,
        h('span', { class: 'calc-books-tip' }, 'PDF, EPUB, Markdown or plain text.', h('span', { class: 'calc-key' }, ' You can also drop them anywhere on this page.'))),
      refusals,
      h('form', { class: 'calc-books-row', onsubmit: addFolder }, pathIn, h('button', { class: 'btn' }, 'Add folder')),
      pathErr,
      h('p', { class: 'legend' }, `A folder, such as an Obsidian vault, is read where it is, and nothing in it is changed.${PATH_TIP}`),
      h('p', { class: 'legend' }, 'What you add stays on the computer Chart Desk runs on.')),
    bar, lists);

  /** Something the server does, then what it says now */
  async function act(ask) {
    try { await ask(); } catch (e) { toast(e.message); }
    return load();
  }
  async function addFolder(e) {
    e.preventDefault();
    const path = pathIn.value.trim();
    if (!path) { pathIn.focus(); return; }
    pathErr.hidden = true;
    try {
      await api(`${LIBRARY}/folders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
      pathIn.value = '';
    } catch (err) { pathErr.hidden = false; pathErr.textContent = err.message; }
    load();
  }
  async function load() {
    const mine = ++asked;
    clearTimeout(timer);
    let next = null, wrong = null;
    try { next = await api(LIBRARY); } catch (e) { wrong = e; }
    if (mine !== asked || !root.isConnected) return;
    if (next) {
      state = next;
      limits = next.limits;
      counted(next.files.length + next.folders.length);
      draw();
      if (next.reading || next.waiting) timer = setTimeout(load, POLL_MS);
    } else {
      bar.hidden = false;
      status.classList.add('bad');
      status.textContent = wrong instanceof TypeError ? 'Chart Desk didn’t answer. Trying again…' : wrong.message;
      timer = setTimeout(load, RETRY_MS);
    }
  }

  // ————— what the tab says —————
  function draw() {
    fill(refusals, refused.length ? h('ul', { class: 'calc-books-refused' }, refused.map(({ name, why }) => h('li', {}, h('b', {}, name), ' ', why))) : null);
    const r = state?.reading, busy = !!(sending || r || state?.waiting);
    const of = (x) => (x.of > 1 ? `${fmt(x.at)} of ${fmt(x.of)}: ` : '');
    status.textContent = sending ? `Adding ${of(sending)}${sending.name}`
      : r?.of ? `Reading ${of(r)}${r.title}${r.note ? ` (note ${fmt(r.note)} of ${fmt(r.notes)})` : ''}`
        : busy ? 'Bringing the search up to date…'
          : state?.stopped ? state.stopped
            : state?.phrases ? `${plural(state.phrases, 'phrase')} to search, read ${clock.format(new Date(state.built))}` : '';
    status.classList.toggle('bad', !busy && !!state?.stopped);
    again.disabled = busy;
    bar.hidden = !busy && !state?.files.length && !state?.folders.length;
    if (!state) return;
    // redrawn only when something in them changed, so a button keeps its focus while the reading goes on
    const now = JSON.stringify([state.files, state.folders, busy, [...unfolded]]);
    if (now === drawn) return;
    drawn = now;
    const waits = busy ? 'Waiting to be read' : 'Not read yet. Press Read again.';
    fill(lists,
      state.files.length ? h('div', { class: 'card' },
        h('div', { class: 'card-toolbar' }, h('h3', { style: 'margin:0' }, 'Your files')),
        folded('files', state.files, (f) => bookRow(f, waits, () => takeOut(f.unread || f.why ? f.file : f.title,
          'The search stops looking through it. Its file moves to the folder “taken out” in Chart Desk’s data/library, and nothing is deleted.', `${LIBRARY}/files/${encodeURIComponent(f.file)}`)))) : null,
      state.folders.map((f) => h('div', { class: 'card' },
        h('div', { class: 'card-toolbar' },
          h('div', { class: 'calc-books-folder' }, h('h3', { style: 'margin:0' }, f.name), h('p', { class: 'calc-book-about' }, f.path)),
          h('button', { class: 'btn sm', onclick: () => takeOut(f.name, 'The search stops looking through it. The folder and everything in it stay as they are.', `${LIBRARY}/folders/${encodeURIComponent(f.id)}`) }, 'Take out')),
        f.gone ? h('p', { class: 'warnnote' }, `${f.gone}${f.books.length ? ' The search still has what was read from it before.' : ''}`)
          : f.unread ? h('p', { class: 'md-note' }, waits)
            : f.books.length ? null : h('p', { class: 'md-note' }, 'There is no PDF, EPUB, Markdown or plain text file in it.'),
        folded(f.id, f.books, (b) => bookRow(b)),
        f.problems.length ? [h('p', { class: 'calc-books-wrong' }, `${plural(f.problems.length, 'item')} couldn’t be read`),
          folded(`${f.id} wrong`, f.problems, (p) => h('div', { class: 'calc-book' }, h('div', { class: 'calc-book-text' }, h('span', {}, p.file), h('span', { class: 'calc-book-about bad' }, p.why))))] : null)));
  }
  function folded(key, list, row) {
    const all = list.length <= FOLD || unfolded.has(key);
    return [(all ? list : list.slice(0, FOLD)).map(row),
      all ? null : h('button', { class: 'btn sm calc-books-more', onclick: () => { unfolded.add(key); draw(); } }, `Show all ${fmt(list.length)}`)];
  }
  function bookRow(b, waits = '', out = null) {
    const parts = b.kind === 'pdf' ? plural(b.chapters, 'page') : b.kind === 'notes' ? plural(b.files, 'note') : b.chapters > 1 ? plural(b.chapters, 'chapter') : '';
    const about = b.unread ? waits : b.why ?? [b.author, parts, b.phrases ? plural(b.phrases, 'phrase') : 'no phrases in it'].filter(Boolean).join(' · ');
    return h('div', { class: 'calc-book' },
      h('div', { class: 'calc-book-text' },
        h('span', { title: b.file || null }, b.kind === 'notes' ? 'Notes' : b.unread || b.why ? b.file : b.title),
        h('span', { class: 'calc-book-about' + (b.why ? ' bad' : '') }, about)),
      out ? h('button', { class: 'btn sm', 'aria-label': `Take out ${b.title}`, onclick: out }, 'Take out') : null);
  }

  // asked in the page, where what happens to the file or folder fits in the question
  function takeOut(name, what, address) {
    const close = () => { modal.remove(); root.focus({ preventScroll: true }); };
    const no = h('button', { class: 'btn', onclick: close }, 'Cancel');
    const modal = h('div', { class: 'overlay', onclick: (e) => { if (e.target === modal) close(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } },
      h('div', { class: 'modal calc-modal calc-modal-sm', role: 'dialog', 'aria-label': 'Take out' },
        h('h3', {}, `Take out ${name}?`), h('p', { class: 'md-note' }, what),
        h('div', { class: 'modal-foot' }, h('div', { class: 'right' }, no,
          h('button', { class: 'btn danger', onclick: () => { close(); act(() => api(address, { method: 'DELETE' })); } }, 'Take out')))));
    document.querySelector('#modal-root').append(modal);
    no.focus();
  }

  fill(box, root);
  view = { root, load, draw, api };
  draw();
  load();
}
