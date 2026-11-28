// ============================================================
// Markdown for the Compatibility tab: Ashtakoota both ways round, led by
// what the eight parts say; how long each recorded birth time holds; the
// texts' cancellations as notes; Mangal dosha for each; where each
// person's lagna, Moon and Venus fall in the other's chart; and Jaimini's
// Upapada and Darakaraka.
// ============================================================
import { MANGAL_FROM, andList, kootaGroups } from '../atlas/compat.mjs';

const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const pts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const ord = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const clock = (c) => `${c.time}${c.day === -1 ? ' the day before' : c.day === 1 ? ' the next day' : c.day ? ` (${c.day > 0 ? '+' : ''}${c.day} days)` : ''}`;
const span = (w) => `${clock(w.fromClock)}–${clock(w.toClock)}`;

/** The eight kootas as three lines: where the Moons agree, partly agree and rub. */
function groupLines(r, notes) {
  const g = kootaGroups(r.kootas);
  const way = (k) => (notes.some((n) => n.startsWith(`${k.name} dosha`)) ? ' (the texts give a cancellation, in the notes)' : '');
  const lines = [];
  if (g.agree.length) lines.push(`- **Agree:** ${g.agree.map((k) => `${k.name}, ${k.theme}`).join(' · ')}`);
  if (g.partly.length) lines.push(`- **Partly:** ${g.partly.map((k) => `${k.name} ${pts(k.points)} of ${k.max}, ${k.theme}`).join(' · ')}`);
  if (g.rub.length) lines.push(`- **Rub:** ${g.rub.map((k) => `${k.name}, ${k.theme}${way(k)}`).join(' · ')}`);
  return lines;
}

export function compatMd(m, nameA = 'First person', nameB = 'Second person') {
  const out = [`# Compatibility — ${nameA} and ${nameB}`, '', `> ${m.standard}`, ''];
  const [r0, r1] = m.readings;
  const same = r0.total === r1.total && r0.kootas.every((k, i) => k.points === r1.kootas[i].points);
  const fixed = m.roles?.groom ? m.readings.find((r) => r.groom === m.roles.groom) : null;
  if (!same && m.roles) out.push(`${fixed ? 'Read one way: ' : ''}${m.roles.why.charAt(0).toUpperCase()}${m.roles.why.slice(1)}.`, '');
  for (const r of same ? [r0] : fixed ? [fixed] : m.readings) {
    const groom = r.groom === 'a' ? nameA : nameB, bride = r.groom === 'a' ? nameB : nameA;
    out.push(`## Ashtakoota · ${pts(r.total)} / 36 · ${same ? 'the same either way round' : `${groom} in the groom’s place`}`, '');
    out.push(...groupLines(r, m.notes), '');
    out.push(table(['Koota', 'Points', groom, bride, 'Reads'],
      r.kootas.map((k) => [k.name, `${pts(k.points)} / ${k.max}`, k.groom, k.bride, k.note || ''])), '');
  }

  if (m.notes.length) out.push('## Notes', '', ...m.notes.map((n) => `- ${n}`), '');

  // how long the recorded birth times hold
  const T = m.timing;
  if (T) {
    out.push('## How long the birth times hold', '');
    const people = [T.a, T.b];
    out.push(table(['', ...people.map((t) => `${t.name} (${t.time ?? 'no birth time'})`)],
      [['The score (the Moon)', (t) => `${span(t.score)} · ${t.score.while}`], ['Lagna', (t) => span(t.lagna)],
        ['Navamsa lagna', (t) => span(t.navLagna)], ['Navamsa Moon', (t) => span(t.navMoon)]]
        .map(([label, f]) => [label, ...people.map((t) => (t.time ? f(t) : '—'))])), '');
    const noTime = [T.a, T.b].filter((t) => !t.time).map((t) => `- ${t.note}`);
    if (noTime.length) out.push(...noTime, '');
    out.push(`> ${T.rule}`, '');
  }

  const cell = (x) => (x === null ? '—' : `${ord(x.house)}${x.dosha ? ' (dosha)' : ''}`);
  const mrow = (name, d) => [name, cell(d.lagna), cell(d.moon), cell(d.venus), d.present ? `present, from ${andList(d.from.map((k) => MANGAL_FROM[k]))}` : 'not present'];
  out.push('## Mangal dosha', '');
  out.push(table(['', 'Mars from the lagna', 'from the Moon', 'from Venus', ''], [mrow(nameA, m.mangal.a), mrow(nameB, m.mangal.b)]), '');
  out.push(m.mangal.match, '');
  const mnotes = [...m.mangal.a.notes, ...m.mangal.b.notes];
  if (mnotes.length) out.push('Cancellations the texts give:', '', ...mnotes.map((n) => `- ${n}`), '');
  out.push(`> ${m.mangal.rule}`, '');

  // the two charts read against each other
  if (m.cross) {
    const h = (n) => (n === null ? '—' : ord(n));
    const crossTable = (rows) => table(['', 'D1 sign', 'from the lagna', 'from the Moon', 'D9 sign', 'from the D9 lagna', 'from the D9 Moon'],
      rows.map((r) => [r.label, r.d1.signName ?? '—', h(r.d1.fromLagna), h(r.d1.fromMoon), r.d9.signName ?? '—', h(r.d9.fromLagna), h(r.d9.fromMoon)]));
    out.push('## In each other’s charts', '');
    out.push(`### ${nameA} in ${nameB}’s chart`, '', crossTable(m.cross.aInB), '');
    out.push(`### ${nameB} in ${nameA}’s chart`, '', crossTable(m.cross.bInA), '');
    out.push(`> ${m.cross.rule}`, '');
  }
  if (m.spouse) {
    const line = (s, nameX, nameY) => {
      if (s.withheld) return `- **${nameX} against ${nameY}’s markers:** ${s.withheld}.`;
      const refs = `Upapada ${s.refs.ul.signName} · the 7th from it ${s.refs.ul7.signName} · Darakaraka ${s.refs.dk.body.charAt(0).toUpperCase() + s.refs.dk.body.slice(1)} in ${s.refs.dk.signName}`;
      const found = s.hits.length ? `${s.hits.map((x) => x.text).join('; ')}.`
        : `${nameX}’s ${s.timeUnknown ? 'Moon falls (no birth time, so no lagna)' : 'lagna and Moon fall'} on none of them.`;
      return `- **${nameX} against ${nameY}’s markers** (${refs}): ${found}`;
    };
    out.push('## Upapada and Darakaraka', '');
    out.push(line(m.spouse.aOnB, nameA, nameB), line(m.spouse.bOnA, nameB, nameA), '');
    out.push(`> ${m.spouse.rule}`);
  }
  return out.join('\n');
}
