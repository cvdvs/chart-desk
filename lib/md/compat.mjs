// ============================================================
// Markdown for the Compatibility tab: Ashtakoota both ways round,
// the texts' cancellations as notes, and Mangal dosha for each.
// ============================================================
import { MANGAL_FROM, andList } from '../atlas/compat.mjs';

const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const pts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const ord = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

export function compatMd(m, nameA = 'First person', nameB = 'Second person') {
  const out = [`# Compatibility — ${nameA} and ${nameB}`, '', `> ${m.standard}`, ''];
  const [r0, r1] = m.readings;
  const same = r0.total === r1.total && r0.kootas.every((k, i) => k.points === r1.kootas[i].points);
  for (const r of same ? [r0] : m.readings) {
    const groom = r.groom === 'a' ? nameA : nameB, bride = r.groom === 'a' ? nameB : nameA;
    out.push(`## Ashtakoota · ${pts(r.total)} / 36 · ${same ? 'the same either way round' : `${groom} in the groom’s place`}`, '');
    out.push(table(['Koota', 'Points', groom, bride, 'Reads'],
      r.kootas.map((k) => [k.name, `${pts(k.points)} / ${k.max}`, k.groom, k.bride, k.note || ''])), '');
  }
  if (m.notes.length) out.push('## Notes', '', ...m.notes.map((n) => `- ${n}`), '');
  const cell = (x) => (x === null ? '—' : `${ord(x.house)}${x.dosha ? ' (dosha)' : ''}`);
  const mrow = (name, d) => [name, cell(d.lagna), cell(d.moon), cell(d.venus), d.present ? `present, from ${andList(d.from.map((k) => MANGAL_FROM[k]))}` : 'not present'];
  out.push('## Mangal dosha', '');
  out.push(table(['', 'Mars from the lagna', 'from the Moon', 'from Venus', ''], [mrow(nameA, m.mangal.a), mrow(nameB, m.mangal.b)]), '');
  out.push(m.mangal.match, '');
  const mnotes = [...m.mangal.a.notes, ...m.mangal.b.notes];
  if (mnotes.length) out.push('Cancellations the texts give:', '', ...mnotes.map((n) => `- ${n}`), '');
  out.push(`> ${m.mangal.rule}`);
  return out.join('\n');
}
