// ============================================================
// Markdown for "On a date" on the Compatibility tab: both people's dasha
// chains that day, what lands where the two charts touch, each one's own
// hits, the eclipses and stations near the date, and the sky read from both.
// ============================================================
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const ord = (n) => (n === null ? '—' : `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const chain = (c) => (c ? `${c.md.lord} / ${c.ad.lord} / ${c.pd.lord} (the ${c.pd.lord} sub-sub-period ${c.pd.start.slice(0, 10)} – ${c.pd.end.slice(0, 10)}; ${c.ad.lord} sub-period ${c.ad.start.slice(0, 10)} – ${c.ad.end.slice(0, 10)})` : '—');
const hl = (x) => `${ord(x.fromLagna)} from the lagna, ${ord(x.fromMoon)} from the Moon`;

export function pairOnMd(r) {
  const { a, b } = r.people;
  const out = [`# ${a.name} and ${b.name} on ${r.date}`, '', `> ${r.rule}`, ''];
  out.push('## Dashas', '', `- **${a.name}:** ${chain(a.chain)}${a.sadeSati ? ` · Sade Sati, ${a.sadeSati} phase` : ''}`,
    `- **${b.name}:** ${chain(b.chain)}${b.sadeSati ? ` · Sade Sati, ${b.sadeSati} phase` : ''}`, '');
  out.push('## Where it lands between them', '');
  out.push(...(r.shared.length ? r.shared.map((x) => `- ${x.text}`) : ['- Nothing lands where the two charts touch.']), '');
  if (r.links.length) out.push(`Where the two charts touch: ${r.links.join('; ')}.`, '');
  for (const [who, p] of [['a', a], ['b', b]]) {
    out.push(`## ${p.name} on their own`, '', ...(r.hits[who].length ? r.hits[who].map((x) => `- ${x.text}`) : ['- Nothing within orb.']), '');
  }
  if (r.eclipses.length || r.stations.length) {
    out.push('## Eclipses and stations near the date', '');
    for (const e of [...r.eclipses, ...r.stations].sort((x, y) => x.at.localeCompare(y.at))) {
      out.push(`- ${cap(e.label)} · ${a.name}: ${hl(e.houses.a)} · ${b.name}: ${hl(e.houses.b)}`);
    }
    out.push('');
  }
  out.push('## The sky that day', '');
  out.push(table(['', 'Position', `${a.name}`, `${b.name}`],
    r.sky.map((x) => [cap(x.key), `${x.sign} ${x.deg}°${x.retro ? ' R' : ''}`, `${ord(x.a.fromLagna)} / ${ord(x.a.fromMoon)}`, `${ord(x.b.fromLagna)} / ${ord(x.b.fromMoon)}`])), '');
  out.push('Houses read from the lagna / from the Moon.');
  return out.join('\n');
}
