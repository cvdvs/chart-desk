# Credits & third-party notices

## Code

- **astronomy-engine** (MIT) © Don Cross — the planetary ephemeris (VSOP87-derived
  series + lunar theory), stated accuracy ±1′ vs JPL over 1700–2100. The server uses the
  npm package; the Sky page uses its browser build, in `ui/vendor/`.
  <https://github.com/cosinekitty/astronomy>
- **jsPDF** (MIT) © James Hall and contributors — PDF export in the browser, also in
  `ui/vendor/`. <https://github.com/parallax/jsPDF>

Swiss Ephemeris is deliberately **not** used — astronomy-engine (MIT) was chosen so
this project's license stays unencumbered.

## Data in this repo

These keep their own licenses. The MIT license covers the code.

- **Cities** (`data/cities/`) — [GeoNames](https://www.geonames.org/), CC BY 4.0,
  reshaped into a small index the app searches on your machine.
- **Stars, constellation lines and names, the Milky Way** (`ui/sky/`) —
  [d3-celestial](https://github.com/ofrohn/d3-celestial), BSD-3-Clause © 2015 Olaf
  Frohn, from the Hipparcos catalog. The license text sits next to the files.
- **The word list** (`data/dictionary/words.txt`) — the headwords of *Webster's New
  International Dictionary*, Second Edition (1934), by way of the `web2` and `web2a`
  lists that ship with BSD and macOS. Its copyright has lapsed.
- **Meanings and word types** (the rest of `data/dictionary/`) — English
  [Wiktionary](https://en.wiktionary.org/), CC BY-SA 4.0, by its contributors, by way of
  [Wiktextract](https://kaikki.org/) (Tatu Ylonen: *Wiktextract: Wiktionary as
  Machine-Readable Structured Data*, LREC 2022). If you pass these files on, or a version
  you changed, they stay CC BY-SA.
- **The 88 constellation figures** (`ui/sky/figures/`) — made for this project with an
  image generator (Figma AI), then each pinned to its own stars.

## Ideas

The card's moving backgrounds are drawn in this project's own code. Some start from other
people's ideas: Mosaic, Flare, Quilt, Split and Sparks from @amananimates on X, Dial from
@motiondsgnr, and Isobars from nicforey.

## Systems implemented

Chart Desk computes charts for four symbolic systems, and counts words in a fifth. It
implements the **calculations only** — it is not affiliated with, endorsed by, or a
product of the originators of these systems, and it ships none of their interpretive
text.

- **Human Design** — the calculation of type, strategy, authority, profile, gates,
  channels, centers, and incarnation cross. "Human Design" and its terminology
  originate with Ra Uru Hu / Jovian Archive.
- **Matrix of Destiny** — the arcana-position calculation. The system originates
  with Natalia Ladini.
- **Vedic astrology (Jyotish)** — classical Parashari and Jaimini rules: whole-sign
  houses, Parashari divisional charts (vargas), Vimshottari dasha, and the K.N. Rao
  standard for Chara Dasha.
  - The annual chart (Tajika Varshaphal) follows Balabhadra's *Hāyanaratna* (1649),
    in Martin Gansten's open-access translation *The Jewel of Annual Astrology*
    (Brill, 2020), and P.V.R. Narasimha Rao's *Vedic Astrology: An Integrated
    Approach* for the Muntha, the five year-lord candidates and the Mudda dasha.
  - Ashtakoota matching uses the Muhurta Chintamani rules as current Indian tools
    score them; its tests reproduce the published examples of Prokerala, AstroSage,
    RoxyAPI and Divine API. Mangal dosha follows Drik Panchang, AstroSage and
    Prokerala, with B.V. Raman's exceptions (*Muhurtha*, 1948) listed, not applied.
- **Tropical (Western) astrology** — whole-sign houses, the solar return, annual
  profections with the traditional rulers, and synastry aspects.
- **Gematria** — 22 ciphers, each written here from its rule. AQ (Alphanumeric Qabbala)
  goes back to the CCRU. AQ Primes, AQ Trigonal, AQ Squares and Synx were devised by
  Luís Gonçalves, and Unun and Vaxen by xenolemur. The numogram, with the names of its
  zones, gates and demons, is the CCRU's.

Ayanamsa: Lahiri (Chitrapaksha). Sidereal positions come from the astronomy-engine
ephemeris; trust the results for births between 1700 and 2100.
