// ============================================================
// The sidebar's folders. A folder is a tag: each person sits in
// their first one, and "family/cousins" is the folder Cousins
// inside Family. Nothing is stored twice, so moving someone in
// the sidebar and changing the tag in their form are the same
// thing, and whatever goes by tag (the dashboard, the exports)
// follows.
// A section keeps the order of its folders, and the empty ones,
// in categories.json (`folders`).
// Only the rules are here. app.js draws them and saves.
// ============================================================

/** A tag as it is saved: lowercase, single-spaced, with no slash to spare (lib/profiles.mjs does the same) */
export const normTag = (t) => String(t).split('/').map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean).join('/');

export const leafOf = (path) => path.slice(path.lastIndexOf('/') + 1);
export const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));   // '' at the top
/** Whether a path is this folder or anywhere inside it */
export const within = (path, folder) => path === folder || path.startsWith(`${folder}/`);

/** The folder someone sits in, or null */
export const folderOf = (p) => p.tags?.[0] ?? null;

/** A section's folders in order: the ones it keeps, then those its people bring. A folder's parents come before it */
export function foldersOf(people, kept = []) {
  const all = new Set();
  for (const path of [...kept, ...people.map(folderOf).filter(Boolean)]) {
    path.split('/').forEach((_, i, parts) => all.add(parts.slice(0, i + 1).join('/')));
  }
  return [...all];
}

/** Paths (someone's tags, or a section's folders) once `from` is called `to`. '' = it is gone, and what was in it moves up */
export const renamed = (paths, from, to) => [...new Set(paths.map((p) => (
  !within(p, from) ? p : to ? to + p.slice(from.length) : p.slice(from.length + 1))).filter(Boolean))];

/** A section's folders with `moving` among them: before the folder `before`, or at the end */
export function placed(folders, moving, before = null) {
  const at = folders.includes(before) ? folders.indexOf(before) : folders.length;
  return [...new Set([...folders.slice(0, at), ...moving, ...folders.slice(at)])];
}

/** Someone's tags once they sit in `folder` (null = in none): the one they leave goes, their other tags stay */
export const tagsIn = (p, folder) => [...new Set([folder, ...(p.tags ?? []).slice(1)].filter(Boolean))];

/**
 * A place number between two neighbors (undefined at either end), so only the one who moved is saved.
 * null = there is none to give, and the whole section has to be numbered again
 */
export function orderBetween(a, b) {
  if (a && a.order == null) return null;   // the unnumbered come last
  const lo = a?.order ?? -Infinity, hi = b?.order ?? Infinity;
  const n = a && hi < Infinity ? (lo + hi) / 2 : a ? lo + 10 : hi < Infinity ? hi - 10 : 0;
  return n > lo && n < hi ? n : null;
}

/** The avatar color most of these people share: their folder is drawn in it */
export function colorOf(people) {
  const n = new Map();
  for (const p of people) if (p.avatar?.color) n.set(p.avatar.color, (n.get(p.avatar.color) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
