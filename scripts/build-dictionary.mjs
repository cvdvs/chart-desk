#!/usr/bin/env node
// ============================================================
// The Calculator's Wiktionary files: parts of speech (the Grammar row), short
// definitions (Meaning) and definition stems (Closest to), for every line of
// data/dictionary/words.txt. The app comes with them built; run this only for
// fresher data.
//
//   node scripts/build-dictionary.mjs path/to/kaikki.org-dictionary-English.jsonl.gz
//
// The download is Wiktextract's English data from kaikki.org (CC BY-SA 4.0, like
// Wiktionary itself). It is read as data, never run. The new files go in as a
// whole folder in one move, so the server never reads half a build, and it picks
// them up by itself. Proper names are left out.
// ============================================================
import { createReadStream, readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, rmSync, renameSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { createHash, randomBytes } from 'node:crypto';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DICT_DIR, POS_ORDER, shardOf, readWordList } from '../lib/gematria/dict.mjs';
import { stemsOf } from '../lib/gematria/theme.mjs';

const CODE = { noun: 'n', verb: 'v', adj: 'a', adv: 'r', prep: 'p', postp: 'p', pron: 'o', det: 'd', article: 'd', conj: 'c', intj: 'i', num: 'u',
  phrase: 'f', prep_phrase: 'f', adv_phrase: 'f', proverb: 'f', contraction: 'k', particle: 't' };
const MAX_DEFS = 3, MAX_GLOSS = 160, MAX_STEMS = 10;
const clip = (s) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > MAX_GLOSS ? `${t.slice(0, MAX_GLOSS - 1)}…` : t; };

/** Everything it makes, in memory: a Map of path under data/dictionary/ → text */
export async function build({ source, words = readWordList(), quiet = false }) {
  const index = new Map(words.map((w, i) => [w, i]));
  const pos = Array.from({ length: words.length }, () => new Set());
  const defs = new Map();   // word → [[code, gloss], …]
  const hash = createHash('sha256');
  const file = createReadStream(source), unzipped = file.pipe(createGunzip());
  file.on('data', (b) => hash.update(b));
  let lines = 0, broken = null;
  const rl = createInterface({ input: unzipped, crlfDelay: Infinity });
  for (const stream of [file, unzipped]) stream.on('error', (e) => { broken ??= e; rl.close(); });
  try {
    for await (const line of rl) {
      lines++;
      if (!quiet && lines % 250000 === 0) process.stdout.write(`  ${lines.toLocaleString('en-US')} entries read\r`);
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const code = CODE[e.pos];
      if (!code || e.lang_code !== 'en') continue;
      const w = String(e.word ?? '').trim().toLowerCase();
      const at = index.get(w);
      if (at === undefined) continue;
      pos[at].add(code);
      const list = defs.get(w) ?? [];
      for (const s of e.senses ?? []) {
        if (list.length >= MAX_DEFS) break;
        const g = s.glosses?.[0];
        if (!g || (s.tags ?? []).includes('obsolete') && list.length) continue;
        list.push([code, clip(g)]);
      }
      if (list.length) defs.set(w, list);
    }
  } catch (e) { broken ??= e; }
  if (broken) {
    throw new Error(broken.code === 'Z_BUF_ERROR' ? 'The download is cut short. Get it again.'
      : /^Z_/.test(broken.code) ? 'This isn’t the .jsonl.gz file from kaikki.org, or it’s damaged.' : `It can’t be read: ${broken.message}`);
  }
  const files = new Map();
  files.set('pos.txt', pos.map((s) => [...s].sort((a, b) => POS_ORDER.indexOf(a) - POS_ORDER.indexOf(b)).join('')).join('\n') + '\n');
  const shards = new Map();
  for (const [w, d] of defs) {
    const k = shardOf(w);
    if (!shards.has(k)) shards.set(k, {});
    shards.get(k)[w] = d;
  }
  for (const k of [...shards.keys()].sort()) files.set(`defs/${k}.json`, JSON.stringify(shards.get(k)));
  // Closest to (theme.mjs): each word's definition stems, as base-36 numbers into the list of stems
  const perWord = words.map((w) => (defs.has(w) ? [...new Set(defs.get(w).flatMap(([, g]) => stemsOf(g)))].slice(0, MAX_STEMS) : []));
  const df = new Map();
  for (const ss of perWord) for (const st of ss) df.set(st, (df.get(st) ?? 0) + 1);
  const vocab = [...df].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([st]) => st);
  const idOf = new Map(vocab.map((st, i) => [st, i]));
  files.set('theme-stems.txt', `${vocab.join('\n')}\n`);
  files.set('theme-index.txt', `${perWord.map((ss) => ss.map((st) => idOf.get(st).toString(36)).join(' ')).join('\n')}\n`);
  const info = {
    built: new Date().toISOString(), source: basename(source), sourceSha256: hash.digest('hex'),
    license: 'CC BY-SA 4.0 (English Wiktionary, by way of Wiktextract / kaikki.org)',
    words: words.length, tagged: pos.filter((s) => s.size).length, defined: defs.size, shards: shards.size, entriesRead: lines,
  };
  files.set('built.json', `${JSON.stringify(info, null, 2)}\n`);
  return { files, info };
}

/** Put a build in place of `dir` in one move; the word list and the README stay the ones that are there. One with far fewer meanings than are there is refused */
export function install(files, dir = DICT_DIR) {
  let had = 0;
  try { had = JSON.parse(readFileSync(join(dir, 'built.json'), 'utf8')).defined ?? 0; } catch { /* the first build here */ }
  const { defined } = JSON.parse(files.get('built.json')), n = (x) => x.toLocaleString('en-US');
  if (!defined || defined < had / 2) throw new Error(`It gives ${defined ? `only ${n(defined)} words` : 'no word'} a meaning${had ? `, and the dictionary here has ${n(had)}` : ''}. Is it the English dictionary from kaikki.org?`);
  const tag = randomBytes(3).toString('hex'), tmp = `${dir}.new-${tag}`, old = `${dir}.old-${tag}`;
  mkdirSync(join(tmp, 'defs'), { recursive: true });
  for (const [rel, text] of files) writeFileSync(join(tmp, rel), text);
  for (const kept of ['words.txt', 'README.md']) if (existsSync(join(dir, kept))) copyFileSync(join(dir, kept), join(tmp, kept));
  if (existsSync(dir)) renameSync(dir, old);
  renameSync(tmp, dir);
  rmSync(old, { recursive: true, force: true });
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const source = process.argv[2];
  if (!source || !existsSync(source)) {
    console.error(`${source ? `There is no file at ${source}. ` : ''}Usage: node scripts/build-dictionary.mjs path/to/kaikki.org-dictionary-English.jsonl.gz\nGet that file from https://kaikki.org/dictionary/English/`);
    process.exit(1);
  }
  const t0 = Date.now();
  let info;
  try { const made = await build({ source }); info = made.info; install(made.files); } catch (e) { console.error(`Nothing was changed. ${e.message}`); process.exit(1); }
  const n = (x) => x.toLocaleString('en-US');
  console.log(`${n(info.entriesRead)} entries read; ${n(info.tagged)} of ${n(info.words)} words have a part of speech, ${n(info.defined)} a meaning (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
