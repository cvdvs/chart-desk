# The Calculator's dictionary

What the Calculator can search before you add anything of your own. The app reads these files and never changes them.

| File | What it is |
|---|---|
| `words.txt` | 310,631 words and short phrases, one a line, lower case, without doubles, sorted |
| `pos.txt` | What each of them can be (`n` noun, `v` verb, `a` adjective, `r` adverb and so on), a line per line of `words.txt` |
| `defs/` | The first few definitions of each word, one file per first two letters |
| `theme-stems.txt`, `theme-index.txt` | The words those definitions use, for "Closest to" |
| `built.json` | When the last four were built, from which download, and how many words they cover |

## Where they come from

**`words.txt`** is Webster's New International Dictionary, Second Edition (1934), by way of `web2` and `web2a`, the word lists macOS and the BSDs keep in `/usr/share/dict`. It is in the public domain: the README beside those lists says the 1934 copyright has lapsed.

**Everything else** is from [English Wiktionary](https://en.wiktionary.org), written by its contributors, by way of [Wiktextract](https://kaikki.org): Tatu Ylonen, "Wiktextract: Wiktionary as Machine-Readable Structured Data", LREC 2022. It is licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), like [Wiktionary itself](https://en.wiktionary.org/wiki/Wiktionary:Copyrights). What was changed: only words in `words.txt` are kept, proper names are left out, and each word has its first three senses at most, cut at 160 characters.

The app's code is MIT. That license doesn't cover the Wiktionary files: if you pass them on, keep this credit and the same license.

## Fresher data

Get `kaikki.org-dictionary-English.jsonl.gz` from [kaikki.org](https://kaikki.org/dictionary/English/) (about 530 MB), then run this from the app's folder. It takes well under a minute:

```
node scripts/build-dictionary.mjs path/to/kaikki.org-dictionary-English.jsonl.gz
```
