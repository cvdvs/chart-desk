// ============================================================
// Markdown for the Tropical tab's layers: the solar return (with
// that year's profection) and synastry between two people. Same
// conventions as format.mjs: full tables, stated conventions,
// honest caveats.
// ============================================================
import { localStamp } from './timing.mjs';

const dms = (deg) => {
  const d = Math.floor(deg);
  const m = Math.floor((deg - d) * 60);
  return `${d}°${String(m).padStart(2, '0')}′`;
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const label = (k) => ({ rahu: 'North Node', asc: 'Ascendant', mc: 'MC' }[k] ?? cap(k));
const ordinal = (n) => {
  const t = n % 100, u = n % 10;
  return `${n}${t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`;
};

export function solarReturnMd(r, profile = {}, tz = 'UTC') {
  const out = [`# Solar return ${r.year} — ${profile.name ?? 'ad-hoc cast'}`, ''];
  out.push(`**Year ${r.completedYears + 1} of life:** from the return on ${localStamp(r.start, tz)} to ${localStamp(r.end, tz)} (${tz}) · tropical, cast for ${r.place} (birthplace), whole-sign houses`, '');
  if (r.caveats.length) out.push(`**Caveats:** ${r.caveats.join('; ')}`, '');
  const c = r.chart;
  if (c.ascendant) out.push(`**Return ascendant:** ${c.ascendant.signName} ${dms(c.ascendant.degInSign)} · **MC:** ${c.mc.signName} ${dms(c.mc.degInSign)}`);
  if (r.profection) out.push(`**Profection:** a ${ordinal(r.profection.house)}-house year · ${r.profection.sign} · lord of the year ${cap(r.profection.lordOfYear)} (traditional rulers)`);
  out.push('', '## Positions at the return', '');
  out.push(table(['Point', 'Sign', 'Degree', 'House', 'Motion'], [
    ...(c.ascendant ? [['Ascendant', c.ascendant.signName, dms(c.ascendant.degInSign), '1', '']] : []),
    ...c.bodies.map((x) => [label(x.key), x.signName, dms(x.degInSign), x.house ? String(x.house) : '—', x.retro ? 'R' : 'D']),
  ]), '');
  return out.join('\n');
}

export function synastryMd(s, nameA = 'First person', nameB = 'Second person') {
  const out = [`# Synastry — ${nameA} and ${nameB}`, ''];
  out.push('Tropical, whole-sign houses. Aspect rule as the natal grid: the Sun and Moon carry a 10° radius, every other point 7°, a pair allows the larger of the two, sextiles half of it. North Node only (the South Node sits opposite it).', '');
  if (s.caveats.length) out.push(`**Caveats:** ${s.caveats.join('; ')}`, '');
  out.push(`## Aspects (${s.aspects.length}, tightest first)`, '');
  out.push(table([nameA, 'Aspect', nameB, 'Orb'], s.aspects.map((a) => [label(a.a), a.type, label(a.b), dms(a.orb)])), '');
  const overlay = (list, who, into) => (list
    ? [`## ${who}'s planets in ${into}'s houses`, '', table(['Point', 'Sign', 'House'], list.map((x) => [label(x.key), x.sign, String(x.house)])), '']
    : [`## ${who}'s planets in ${into}'s houses`, '', `*${into} has no birth time, so no houses to place them in.*`, '']);
  out.push(...overlay(s.aInB, nameA, nameB), ...overlay(s.bInA, nameB, nameA));
  return out.join('\n');
}
