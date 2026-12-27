// ============================================================
// The Calculator's dictionary: the word list, and what a word is and means.
//
// data/dictionary/ comes with the app (its README.md says where each file is from
// and under which license):
//   words.txt        310,631 words and short phrases, Webster's Second, sorted
//   pos.txt          one line per line of words.txt: its parts of speech as letters, or empty
//   theme-stems.txt  the stems used in definitions, most common first
//   theme-index.txt  one line per line of words.txt: its definitions' stems, base-36 numbers into theme-stems.txt
//   defs/<xx>.json   the first few definitions, a file per first two letters
//   built.json       when the last four were built, from which download, and counts
// All but words.txt are from English Wiktionary (CC BY-SA 4.0), built by
// scripts/build-dictionary.mjs.
// ============================================================
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readThemeFiles } from './theme.mjs';

export const DICT_DIR = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), 'data/dictionary');
//   n noun · v verb · a adjective · r adverb · p preposition · o pronoun · d determiner or article
//   c conjunction · i interjection · u number · f phrase · k contraction · t particle
export const POS_ORDER = 'nvarpodciuftk';
const LICENSE_URL = 'https://en.wiktionary.org/wiki/Wiktionary:Copyrights';

/** Which defs file a word's meaning is in: its first two letters, accents dropped, anything else as _ */
export const shardOf = (w) => {
  const s = String(w).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '_');
  return (s + '__').slice(0, 2);
};
/** The word as the word list spells it: lower case, single spaces */
export const asWord = (t) => String(t).toLowerCase().trim().replace(/\s+/g, ' ');

const linesOf = (file) => {
  const a = readFileSync(file, 'utf8').split('\n');
  if (a.at(-1) === '') a.pop();
  return a;
};
/** The word list, in its own order: sorted the way JavaScript sorts strings */
export const readWordList = (dir = DICT_DIR) => (existsSync(join(dir, 'words.txt')) ? linesOf(join(dir, 'words.txt')) : []);

/** The dictionary's Wiktionary side. The files are read when first needed, and again after a rebuild (built.json changes) */
export function makeDictionary(dir = DICT_DIR) {
  const BUILT = join(dir, 'built.json');
  let stamp = null, pos = null, theme = null, info = null;
  const shards = new Map();
  function fresh() {
    const s = existsSync(BUILT) ? statSync(BUILT).mtimeMs : 0;
    if (s !== stamp) {
      stamp = s; pos = null; theme = null; shards.clear();
      try { info = s ? JSON.parse(readFileSync(BUILT, 'utf8')) : null; } catch { info = null; }
    }
    return info;
  }
  return {
    /** { built, source, words, tagged, defined, … }, or null when the files aren't there */
    info: () => fresh(),
    /** A stamp that changes with each rebuild, for caches built on top */
    stamp: () => (fresh(), stamp),
    /** Parts of speech per word-list line (letters), or null when the files don't line up with `count` */
    pos(count) {
      if (!fresh()) return null;
      if (pos === null) { try { pos = linesOf(join(dir, 'pos.txt')); } catch { pos = []; } }
      return pos.length === count ? pos : null;
    },
    /** The theme index (theme.mjs readThemeFiles), or null */
    theme(count) {
      if (!fresh()) return null;
      if (theme === null) {
        try { theme = readThemeFiles(readFileSync(join(dir, 'theme-stems.txt'), 'utf8'), readFileSync(join(dir, 'theme-index.txt'), 'utf8'), count) ?? false; }
        catch { theme = false; }
      }
      return theme || null;
    },
    /** What the page's Meaning button shows for a word: `meanings` is [[part of speech letter, definition], …], or null when Wiktionary has none */
    meaning(word) {
      if (!fresh()) return null;
      const w = asWord(word), k = shardOf(w);
      if (!shards.has(k)) {
        let d = {};
        const f = join(dir, 'defs', `${k}.json`);
        try { if (existsSync(f)) d = JSON.parse(readFileSync(f, 'utf8')); } catch { d = {}; }
        shards.set(k, d);
      }
      const d = shards.get(k);
      return {
        word: w, meanings: Object.hasOwn(d, w) ? d[w] : null, url: `https://en.wiktionary.org/wiki/${encodeURIComponent(w.replace(/ /g, '_'))}`,
        license: 'CC BY-SA', licenseUrl: LICENSE_URL, source: 'English Wiktionary',
      };
    },
  };
}
