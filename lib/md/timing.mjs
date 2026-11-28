// ============================================================
// Markdown for the timing views: transits (gochara + Sade Sati)
// and the annual chart (Varshaphal). Same conventions as
// format.mjs: full tables, stated conventions, honest caveats.
// ============================================================
const dms = (deg) => {
  const d = Math.floor(deg);
  const m = Math.floor((deg - d) * 60);
  return `${d}°${String(m).padStart(2, '0')}′`;
};
const day = (iso) => iso.slice(0, 10);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');

/** "2026-06-15 19:59" in the given time zone. */
export function localStamp(iso, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function transitsMd(t, profile = {}) {
  const out = [`# Transits — ${profile.name ?? 'ad-hoc cast'}`, ''];
  const from = t.natal.lagnaSign
    ? `the natal Moon (${t.natal.moonSign}) and lagna (${t.natal.lagnaSign})`
    : `the natal Moon (${t.natal.moonSign}); no birth time, so no lagna`;
  out.push(`**Date:** ${day(t.at)} · sidereal (Lahiri ${dms(t.ayanamsa.deg)}), ${t.node} nodes · houses counted whole-sign from ${from}`, '');
  out.push(table(
    ['Graha', 'Sign', 'Degree', 'Nakshatra', 'From Moon', 'From lagna', 'Leaves sign'],
    t.rows.map((r) => [
      `${cap(r.key)}${r.retro ? ' ℞' : ''}`, r.sign, dms(r.degInSign),
      `${r.nakshatra.name} p${r.nakshatra.pada}`, String(r.fromMoon), r.fromLagna === null ? '—' : String(r.fromLagna),
      r.stay.until ? `${day(r.stay.until)} → ${r.stay.to}` : '—',
    ]),
  ), '');
  const ss = t.sadeSati;
  out.push('## Sade Sati', '');
  out.push(`Saturn through the 12th, 1st and 2nd signs from the natal Moon (${ss.moonSign}).`, '');
  const w = ss.current ?? ss.next;
  if (ss.active) {
    out.push(`**Running now**${ss.phase === 'pause' ? ' (Saturn has stepped briefly past the 2nd, retrograde, and comes back)' : ` (${ss.phase} phase)`} · ${day(w.start)} → ${day(w.end)}`, '');
  } else if (w) {
    out.push(`**Not running.** Next: ${day(w.start)} → ${day(w.end)}`, '');
  } else {
    out.push('**Not running**, and none starts in the next 32 years.', '');
  }
  if (w) {
    out.push(table(['Phase', 'Saturn in', 'From', 'To'],
      w.phases.map((p) => [`${cap(p.phase)} (${p.house === 1 ? '1st' : p.house === 2 ? '2nd' : '12th'} from Moon)`, p.sign, day(p.from), day(p.to)])), '');
    out.push('*A retrograde step back out of the three signs (under a year) counts inside the same Sade Sati, so phases can overlap.*', '');
  }
  return out.join('\n');
}

export function yearMd(y, profile = {}, tz = 'UTC') {
  const out = [`# Varshaphal ${y.year} — ${profile.name ?? 'ad-hoc cast'}`, ''];
  out.push(`**Year ${y.completedYears + 1} of life:** from the return on ${localStamp(y.start, tz)} to ${localStamp(y.end, tz)} (${tz}) · cast for ${y.place} (birthplace) · sidereal Sun return, Lahiri ${dms(y.ayanamsa.deg)}, whole-sign houses`, '');
  if (y.caveats.length) out.push(`**Caveats:** ${y.caveats.join('; ')}`, '');
  if (y.lagna) out.push(`**Year lagna:** ${y.lagna.sign} ${dms(y.lagna.degInSign)} (${y.lagna.nakshatra.name} p${y.lagna.nakshatra.pada}), lord ${cap(y.lagna.lord)}`);
  if (y.muntha) out.push(`**Muntha:** ${y.muntha.sign}, in the ${y.muntha.house}${['', 'st', 'nd', 'rd'][y.muntha.house] ?? 'th'}, lord ${cap(y.muntha.lord)}`);
  out.push('', '## Planets at the return', '');
  out.push(table(['Graha', 'Sign', 'Degree', 'Nakshatra', 'House'],
    y.planets.map((p) => [`${cap(p.body)}${p.retro ? ' ℞' : ''}`, p.sign, dms(p.degInSign), `${p.nakshatra.name} p${p.nakshatra.pada}`, p.house === null ? '—' : String(p.house)])), '');
  if (y.yearLords) {
    out.push(`## Year-lord candidates (a ${y.yearLords.day ? 'day' : 'night'} return)`, '');
    out.push(table(['Office', 'Lord'], y.yearLords.candidates.map((c) => [c.label, cap(c.lord)])), '', `> ${y.yearLords.note}`, '');
  }
  if (y.mudda) {
    out.push('## Mudda dasha', '');
    out.push(table(['Lord', 'Starts', 'Ends'], y.mudda.periods.map((m) => [
      `${cap(m.lord)}${m.part === 'balance' ? ' (balance)' : m.part === 'rest' ? ' (the rest)' : ''}`,
      localStamp(m.start, tz), localStamp(m.end, tz),
    ])), '', `> ${y.mudda.note}`, '');
  }
  return out.join('\n');
}
