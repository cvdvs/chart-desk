# Chart Desk

A local, on-device astrology desk. It computes **Vedic** (Jyotish), **tropical**,
**Human Design**, and **Matrix of Destiny** charts for saved people or one-off casts, and
serves them as a small web app, as clean Markdown packs, and as SVG/PDF drawings. It also
shows the real sky over any place and moment, keeps a journal along the dashas, and has a
gematria calculator that can search your own books. Everything runs on your own machine —
no accounts, no network calls, no analytics, nothing leaves the device.

It is deliberately unbranded and utility-first: a workbench, not a product.

![The Sky page: the zodiac, the planets and the constellation figures over their stars](docs/screenshots/sky.webp)

![A Vedic birth chart in Chart Desk: the North Indian diamond, the at-a-glance card and the dasha bar](docs/screenshots/vedic.png)

## What it computes

- **Vedic / Jyotish** — D1 through D144 divisional charts, whole-sign houses,
  panchanga (tithi, nakshatra, yoga, karana, vara, hora), Vimshottari dasha (down
  to sub-sub-periods, with the native's age at each), Jaimini chara karakas and
  K.N. Rao Chara Dasha, dignities, aspects, arudhas, ashtakavarga.
- **Human Design** — type, strategy, authority, profile, definition, incarnation
  cross, gates, channels, centers, and the four Variables, drawn as a bodygraph.
- **Matrix of Destiny** — the full octagram, chains, chakra table, and age ring,
  with the calendar dates of every period.
- **The year** — Varshaphal, the Tajika annual chart: cast for the moment the
  sidereal Sun returns to its birth degree, with the year's lagna and Muntha, the
  five candidates for the year lord, and the Mudda dasha that divides the year.
  Step back and forward through the years.
- **Transits** — the nine grahas on any date, counted from the natal Moon and lagna,
  with when each one changes sign, and Sade Sati dated from Saturn's real sign
  changes, retrograde returns included.
- **Compatibility** — Ashtakoota, the 36-point guna milan of the two Moons, and
  Mangal dosha for both people. The classical tables score some kootas by the
  groom's side and the bride's, so with a man and a woman (each person can carry a
  gender) it reads the one way, and otherwise both ways round. Doshas are scored the way the common tools print them; the texts'
  cancellations are listed beside them, not applied. It leads with where the two Moons
  agree and where they rub, shows how far each recorded birth time can be off before the
  reading changes, and goes past the Moons: where each person's lagna, Moon and Venus fall
  in the other's chart (D1 and D9), and Jaimini's Upapada and Darakaraka. **On a date** reads
  one day from both charts: each one's dashas, the eclipses and stations around it, and
  what lands where the two charts touch.
- **Tropical** — the Western view in its own tab: the natal wheel, the solar return
  with that year's profection, and synastry between any two people on the desk.
- **The Sky** — the real sky over a place you choose, at any moment from 1800 to 2399:
  the planets, 5,044 stars, the Milky Way, and all 88 constellations with a figure drawn over
  each. Drag to look around, open someone's birth sky, or press Play and watch it turn.
- **The sky right now** — on the dashboard, every body in both zodiacs: sign,
  degree, retrograde, nakshatra and pada, and when each one changes sign. Pick a date
  and it shows that day instead.
- **Journal** — a person's life laid out along the Vimshottari dasha, period by period,
  with room for your own note on each. The notes stay in that person's file, and the
  versions you replace are kept in `data/history`.
- **People in folders** — inside each section of the sidebar, and a folder can hold folders.
  The first tag someone has is their folder: `family/cousins` is Cousins inside Family, and
  a filter or an export for `family` finds the cousins too. Drag people where you want them,
  or right-click someone to edit, move or remove them.
- **Exports** — every view as Markdown or PDF, grouped the way the tabs are: the
  intake pack with everything, the Vedic charts, dashas, year and transits, the
  tropical natal chart, solar return and synastry, Human Design, Matrix, and
  compatibility with anyone on the desk. Every chart drawing saves as a PNG.
- **Calculator** — gematria in 22 ciphers. Type a phrase to see its values, search for
  words that share them, or set a target and find the endings that reach it. Phrases you
  save keep notes, tags and collections. What you typed and didn't save yet waits in your
  browser, thirty days at most. Any phrase makes a card, still or moving.
- **Research tools** — filter a cohort by category, tag, or *placement*
  (`moon.nakshatra=Magha`) and export one row per person as Markdown or CSV, with a
  distribution of every column. Bulk-import many people from a list at once.

Charts degrade honestly: with no birth time, the cast falls back to noon, the
Human Design chart is withheld (it needs the hour), and house/varga layers carry a
caveat rather than pretending precision.

## Bring your own books and notes

The Calculator works offline with a free dictionary: the 1934 Webster's word list and
Wiktionary's meanings. Add your own PDFs, EPUBs, Markdown or text files, or point it at a
folder such as an Obsidian vault, and it searches those too: every hit names the book and
the chapter or page. It reads for phrases, up to eight words between two punctuation marks,
and leaves out longer runs of words, so it isn't a full-text search.

What you add stays on your computer. The app reads a folder where it is and never writes to
it, and git ignores your files and the index built from them. A Mac reads PDFs with what it
already has. On Linux, install the package `poppler-utils` first; on Windows, get
[Poppler](https://github.com/oschwartz10612/poppler-windows/releases) and add its
`Library\bin` folder to your PATH.

Scanned books have no text to read until they go through OCR.
[obsidian-bookshelf](https://github.com/cvdvs/obsidian-bookshelf) turns ebooks and scans into
Markdown, and the Calculator reads the folders it makes, chapter by chapter.

## Screenshots

Everyone in these screenshots is invented. Two of them, River and Nadia, ship with the
app.

| | |
|---|---|
| ![The journal: a dasha period with its marks and a note](docs/screenshots/journal.png) | ![The Calculator with a phrase in all 22 ciphers, in dark mode](docs/screenshots/calculator.png) |
| Journal: every period of the Vimshottari dasha, with room for a note | Calculator: a phrase in 22 ciphers, and the words that share its values |
| ![Two people on one date: their dashas, and what lands where the charts touch](docs/screenshots/compatibility-date.png) | ![Phrases that share a value: a line from a folder of poems first, then dictionary words](docs/screenshots/calculator-books.png) |
| Compatibility, on a date | What shares a value: your own books and notes first, then the dictionary |
| ![The dashboard with the sky right now](docs/screenshots/dashboard.png) | ![The annual chart for one year, in dark mode](docs/screenshots/year.png) |
| Dashboard, with every body's sign and how long it stays | The year: Varshaphal, its lagna and Muntha |
| ![The sidebar: a folder inside a folder, and the menu a right-click opens](docs/screenshots/folders.png) | ![Move to, with every section and its folders, in dark mode](docs/screenshots/folders-move.png) |
| People in folders, and what a right-click opens | Move to…, with every section and folder |
| ![Transits on a date and the Sade Sati phases](docs/screenshots/transits.png) | ![Ashtakoota between two people: where the Moons agree and rub, and how long each birth time holds](docs/screenshots/compatibility.png) |
| Transits on a date, and Sade Sati | Compatibility: where the two Moons agree and rub, both ways round |
| ![Each person's lagna, Moon and Venus in the other's chart, D1 and D9, in dark mode](docs/screenshots/compatibility-charts.png) | ![The tropical wheel and positions](docs/screenshots/tropical.png) |
| Each in the other's chart, D1 and D9, and how long the birth times hold | Tropical: wheel, solar return, synastry |
| ![The Vimshottari dasha timeline with the running periods open, in dark mode](docs/screenshots/dashas.png) | ![The Matrix of Destiny octagram and its age ring with dates](docs/screenshots/matrix.png) |
| Vimshottari dashas, the running chain open | Matrix of Destiny, each period with its dates |
| ![A Human Design bodygraph, in dark mode](docs/screenshots/human-design.png) | ![The phrase card with its colors and backgrounds, in dark mode](docs/screenshots/calculator-card.png) |
| Human Design bodygraph | A phrase card, still or moving |

It works on a phone-sized screen too:

<p>
<img src="docs/screenshots/phone-dashboard.png" width="260" alt="The dashboard on a phone, the sky's positions at the top">
<img src="docs/screenshots/phone-sky.webp" width="260" alt="The Sky page on a phone">
<img src="docs/screenshots/phone-chart.png" width="260" alt="A Vedic chart on a phone, in dark mode">
</p>

## Quick start

Requires **Node.js 18+**. No build step, two small dependencies.

```bash
npm install
npm start
```

Then open <http://127.0.0.1:4700>. Two fictional sample profiles are included so
there is something to look at; right-click one to remove it, and add your own.

What is new in each version is in [CHANGELOG.md](CHANGELOG.md).

Run the tests (engine fixtures vs. astronomy-engine and published references, plus
the HTTP API end-to-end):

```bash
npm test
```

## For agents / LLMs

The whole API self-describes at <http://127.0.0.1:4700/llms.txt>. The one call that
returns everything for a chart is:

```bash
curl -s http://127.0.0.1:4700/api/profiles/<slug>/atlas.md
```

Every view is available as JSON (drop the `.md`) and most as SVG. See `llms.txt`
for the full contract, the field paths used by the research filter, and the bulk
import/export endpoints.

## Project layout

```
server.mjs         zero-dependency HTTP server (node:http) on 127.0.0.1:4700
lib/engine/        the math: ephemeris, jyotish, humandesign, matrix, geo
lib/atlas/         panchanga, jaimini, nakshatra data, the live sky, transits,
                   the annual chart, the journal, two people, the tropical return
lib/gematria/      the Calculator's search: the dictionary, your phrases, books and notes
lib/svg/           chart renderers (north/south, wheel, bodygraph, octagram)
lib/md/            the Markdown export layer + bulk research/archive
ui/                the browser app (vanilla JS, no framework); ui/sky/ holds the star data
data/              profiles, categories, the city index and the free dictionary; also what
                   you add: phrases, books and notes (never in git)
scripts/           rebuild the star data, the dictionary and the cipher test values
test/              the test suites
mac/               optional native Mac wrapper (a WebKit window onto the server)
```

## Optional: run it as a Mac app

`mac/` holds a tiny Objective-C + WebKit wrapper that opens the local server in its
own window. `mac/build.sh` compiles it, ad-hoc signs it, and installs it to
`/Applications`. See `mac/README.md`. It is only a window onto the server — the
server still does all the work.

## License & credits

MIT — see [LICENSE](LICENSE). Third-party notices and the systems implemented are
in [CREDITS.md](CREDITS.md). In short: the ephemeris is astronomy-engine (MIT);
Human Design and Matrix of Destiny are third-party systems, and this project
implements only the calculations, shipping none of their interpretive text.
