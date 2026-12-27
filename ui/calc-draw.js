// ============================================================
// Draw: one of the saved phrases at random, turned over like a card, with its
// note under it when it has one.
//
// The card is the phrase card's own picture, on the background and in the
// colors used last. Its back is the same for every card, so nothing gives away
// which one is coming. With Reduce Motion on, the next card is just there.
//
// A draw changes nothing that is saved; the browser only remembers which one
// came last. calc.js loads it on first use.
// ============================================================
import { SIZE, paintFace, paintBack } from './calc-card.js';

/** One at random; never the one drawn last while there are others */
export function pickOne(list, last, random = Math.random) {
  const others = list.filter((p) => p.id !== last), from = others.length ? others : list;
  return from[Math.floor(random() * from.length)];
}

/** The dialog, with a first card drawn. list(): the saved phrases · face(p): what its picture is made of · openCard(p) opens over this one · closed() */
export function openDraw({ h, store, list, face, openCard, closed }) {
  const root = document.querySelector('#modal-root');
  let p = null, turning = false;
  const side = (name, more) => h('canvas', { width: String(SIZE), height: String(SIZE), class: `calc-draw-${name}`, ...more });
  const front = side('front', { role: 'img' }), back = side('back', { 'aria-hidden': 'true' });
  const card = h('div', { class: 'calc-draw-flip' }, back, front);
  const from = h('h3'), line = h('p', { class: 'calc-draw-note', role: 'status' });
  const btn = (name, act, more = '') => h('button', { type: 'button', class: `btn${more}`, onclick: () => { if (!turning) act(p); } }, name);
  const againBtn = btn('Draw again', draw, ' primary'), cardBtn = btn('Phrase card', openCard);
  const box = h('div', { class: 'modal calc-draw', role: 'dialog', 'aria-label': 'Draw', tabindex: '-1' },
    h('div', { class: 'calc-draw-head' }, from, h('button', { type: 'button', class: 'calc-x', 'aria-label': 'Close', onclick: () => close() }, '×')),
    h('div', { class: 'calc-draw-card' }, card), line, h('div', { class: 'calc-draw-acts' }, againBtn, cardBtn));
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } }, box);
  const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === overlay) close(); };   // not while something is open over it
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); front.width = back.width = 0; closed(); };   // an iPhone caps how much drawing a page may hold

  const turn = (a, b, timing) => {
    card.style.transform = `rotateY(${b}deg)`;   // where it stays afterwards
    return card.animate({ transform: [`rotateY(${a}deg)`, `rotateY(${b}deg)`] }, { fill: 'backwards', ...timing }).finished;
  };
  async function draw() {
    const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches, first = !p;
    turning = true; box.classList.add('turning');
    paintBack(back, store);   // every time: a phrase card opened since may have changed the colors
    if (moving && !first) await turn(0, 180, { duration: 260, easing: 'ease-in' });   // away, and the next one is painted behind its back
    if (!overlay.isConnected) return;
    p = pickOne(list(), store.get('cd-calc-drawn', ''));
    store.set('cd-calc-drawn', p.id);
    paintFace(front, { store, ...face(p) });
    if (moving) {
      await turn(180, 360, { duration: 620, delay: first ? 220 : 40, easing: 'cubic-bezier(.3, .55, .2, 1)' });
      card.style.transform = '';
    }
    // the words wait for the card
    front.setAttribute('aria-label', `Phrase card: ${p.text}`);
    from.textContent = p.folder ? `From ${p.folder}` : 'From your saved phrases';
    line.textContent = p.note;
    line.classList.toggle('long', p.note.length > 110);
    line.scrollTop = 0;
    turning = false; box.classList.remove('turning');
  }

  againBtn.hidden = list().length < 2;
  root.append(overlay);
  document.addEventListener('keydown', onKey);
  draw();
  (againBtn.hidden ? box : againBtn).focus({ preventScroll: true });
}
