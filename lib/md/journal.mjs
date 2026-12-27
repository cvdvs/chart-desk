// ============================================================
// Markdown for the dasha journal: each mahadasha with its lord's
// geometry, markers and arcana and its note, the antardashas as a table
// with theirs, and every pratyantardasha that carries a note.
// ============================================================
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const ord = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const day = (iso) => iso.slice(0, 10);
const span = (s) => `${s.years}y ${s.months}m ${s.days}d`;
const deg = (d) => `${Math.floor(d)}°${String(Math.floor((d % 1) * 60)).padStart(2, '0')}′`;
const cell = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\s*\n+\s*/g, ' / ').trim();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const geometryText = (g) => [
  `${g.signName} ${deg(g.deg)}${g.retro ? ' R' : ''}`,
  `${g.nakshatra} ${g.pada}`,
  g.house ? `${ord(g.house)} house` : null,
  { exalted: 'exalted', mulatrikona: 'mulatrikona', own: 'own sign', friend: 'friend’s sign', enemy: 'enemy’s sign', debilitated: 'debilitated' }[g.dignity] ?? null,
  g.karaka ? g.karaka.name : null,
].filter(Boolean).join(' · ');
const marks = (m) => (m.list.length ? m.list.map((x) => `${x.tone === 'ease' ? '+' : '−'} ${x.text}`).join(', ') : '—');
const arcana = (a) => a.map((x) => `${x.value} ${x.name}${x.main && a.length > 1 ? ' (most)' : ''}`).join(' · ') || '—';

export function journalMd(j, profile) {
  const out = [`# Dasha journal — ${profile.name}`, '', `> ${j.rule}`, ''];
  if (j.timeUnknown) out.push('> No birth time: the dashas are counted from noon, so their dates can be off by years. The houses, lordships and bindus are left out.', '');
  for (const md of j.periods) {
    out.push(`## ${md.n}. ${md.lord} · ${day(md.start)} – ${day(md.end)} · (${ord(md.sequence)}) ${md.tara}${md.now ? ' · running now' : ''}`, '');
    out.push(`${span(md.span)}, ages ${md.ageStart}–${md.ageEnd}${md.fromBirth ? ' (from birth, the balance of the period)' : ''}`, '');
    out.push(`- **Geometry:** ${geometryText(md.geometry)}`, `- **Markers:** ${marks(md.markers)}`,
      `- **Opens with:** ${md.opensWith ? `${md.opensWith.value} ${md.opensWith.name}` : '— (past the Matrix ring, 80)'}`);
    if (md.note.trim()) out.push(`- **Notes:** ${md.note.trim().replace(/\n/g, '\n  ')}`);
    out.push('');
    out.push(table(['Age', 'Sub-period', 'Start', 'Span', 'Geometry', 'Markers', 'Arcana', 'Notes'],
      md.antardashas.map((ad) => [
        String(ad.ageStart), `${ad.lord}${ad.now ? ' ●' : ''}`, day(ad.start), span(ad.span),
        geometryText(ad.geometry), marks(ad.markers), arcana(ad.arcana), cell(ad.note),
      ])), '');
    const pds = md.antardashas.flatMap((ad) => ad.pratyantardashas.filter((pd) => pd.note.trim())
      .map((pd) => `- **${ad.lord} / ${pd.lord}** · ${day(pd.start)} – ${day(pd.end)} · age ${pd.ageStart}: ${cell(pd.note)}`));
    if (pds.length) out.push(`Notes on ${cap(md.lord)}'s sub-sub-periods:`, '', ...pds, '');
  }
  if (j.loose.length) {
    const lords = (key) => key.split('@')[0].replace(/\//g, ' / ');
    out.push('## Notes without a period', '', 'The birth details changed after these were written, and on this chart their years belong to other periods, or come before the birth.', '',
      ...j.loose.map((n) => `- **${lords(n.key)}**${n.from ? ` · ${n.from}${n.to ? ` – ${n.to}` : ''}` : ''}${n.now ? `, now ${lords(n.now)}` : ''}: ${n.note.trim().replace(/\n/g, '\n  ')}`), '');
  }
  return out.join('\n');
}
