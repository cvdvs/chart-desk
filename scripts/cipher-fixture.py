#!/usr/bin/env python3
"""The Calculator's reference values, worked out a second time.

    python3 scripts/cipher-fixture.py            writes test/fixtures/ciphers.json
    python3 scripts/cipher-fixture.py "a phrase"  prints one phrase in every cipher

ui/gematria.js counts in JavaScript with tables built once. This counts in Python,
from each cipher's rule as words, letter by letter, sharing no code with it. When
test/calculator.mjs finds the same numbers in both, a slip in either one shows.
"""
import hashlib
import json
import string
import sys
import unicodedata
from pathlib import Path

LETTERS = string.ascii_lowercase
ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"]   # a keyboard, row by row

PHRASES = [
    "", " ", "a", "z", "0", "9", "q", "m", "aa", "az", "zz", "10",
    "The sea at night", "the SEA   at   night", "Count the letters", "A letter is a number",
    "Abacus and counting stones", "Every good key opens one door", "quick brown fox jumps over a lazy dog",
    "Pack my box with five dozen liquor jugs", "Sphinx of black quartz, judge my vow", "0123456789",
    "Room 101", "7 bridges of Konigsberg", "3.14159", "route 66 & highway 61", "one-two-three", "don't",
    "Ștefan cel Mare", "Țară și pădure", "Café crème, naïve façade.", "Łódź", "Søren Æther", "Straße", "İzmir ışık", "Đorđe œuvre þing",
    "ψῆφος", "мир", "✦ 🜁 ✦", "\ufb01nal o\ufb03ce \ufb06one", "\uff21\uff31 \uff11\uff12\uff13", "a [note] b", "[whole] thing [in] brackets", "open [bracket only",
    "tab\tand\nnewline", "a very long line " * 20,
]
NUMBERS = [*range(0, 200), 219, 256, 333, 339, 360, 555, 666, 777, 980, 999, 1000, 1024, 1260, 1296, 2026, 4523, 5184, 7919, 9999,
           65536, 99991, 104729, 123456, 999983, 1299709, 4999999, 5000011, 7654321, 9999991]


def fold(text):
    """Lower case, with every accented letter as its plain one, joined letters apart and wide ones as plain ones."""
    text = "".join(unicodedata.normalize("NFKC", ch) if "\ufb00" <= ch <= "\ufb06" or "\uff01" <= ch <= "\uff5e" else ch for ch in text.lower())
    spelled = {"ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ħ": "h", "ŋ": "n", "ĸ": "k", "ı": "i"}
    out = []
    for ch in unicodedata.normalize("NFD", text):
        if unicodedata.category(ch) == "Mn":
            continue
        out.append(spelled.get(ch, ch))
    return "".join(out)


def is_prime(n):
    return n > 1 and all(n % d for d in range(2, int(n ** 0.5) + 1))


def nth_prime(n):
    """2 is the first."""
    found, k = 0, 1
    while found < n:
        k += 1
        if is_prime(k):
            found += 1
    return k


def nth_divisor(of, n):
    """1 is the first."""
    found = [d for d in range(1, of + 1) if of % d == 0]
    return found[n - 1]


# ————— where a character stands —————
def aq_place(ch):
    if ch.isdigit():
        return int(ch)
    return ord(ch) - ord("a") + 10


def nq_place(ch):
    return "".join(ROWS).index(ch)


# ————— one character in each cipher: a letter's value, and a digit's —————
def standard(ch):
    n = ord(ch) - ord("a") + 1
    if n <= 9:
        return n
    if n <= 18:
        return (n - 9) * 10
    return (n - 18) * 100


def reduction(ch):
    n = ord(ch) - ord("a") + 1
    while n > 9:
        n = sum(int(d) for d in str(n))
    return n


def on_places(place, rule):
    """A cipher that gives letters and digits a place, then a value for the place."""
    return lambda ch: rule(place(ch))


def letters_only(rule):
    return lambda ch: rule(ch) if ch in LETTERS else 0


def add_up(count, brackets=True):
    def value(text):
        if not brackets:   # from the first [ to the last ], as long as something is between them
            for line in text.split("\n"):
                a, b = line.find("["), line.rfind("]")
                if a >= 0 and b > a + 1:
                    text = text.replace(line, line[:a] + line[b + 1:], 1)
        return sum(count(ch) for ch in fold(text) if ch in LETTERS + string.digits)
    return value


def xenocurrent(text, antipodal):
    """Pairs of neighbors, read as base-36 numbers, point into a ring of 54 digits:
    the digital root of a power of two divided by nine, whole part, with 0 written 9."""
    ring = []
    for k in range(54):
        q = 2 ** k // 9
        while q > 9:
            q = sum(int(d) for d in str(q))
        ring.append(q or 9)
    s = [ch for ch in fold(text) if ch in LETTERS + string.digits]
    if antipodal:
        folded = []
        while s:
            folded.append(s.pop(0))
            if s:
                folded.append(s.pop())
        s = folded
    if len(s) == 1:
        return ring[int(s[0], 36)]
    return sum(ring[int(a + b, 36) % 54] for a, b in zip(s, s[1:]))


square = lambda n: n * n
triangle = lambda n: sum(range(n + 1))
prime = lambda n: 1 if n == 0 else nth_prime(n)
aq = add_up(on_places(aq_place, lambda n: n))
synx = add_up(on_places(aq_place, lambda n: nth_divisor(1260, n + 1)))
atlantean = letters_only(lambda ch: standard(ch) - aq_place(ch))

CIPHERS = {
    "aq": aq,
    "ordinal": add_up(letters_only(lambda ch: LETTERS.index(ch) + 1)),
    "aq-primes": add_up(on_places(aq_place, prime)),
    "aq-trigonal": add_up(on_places(aq_place, triangle)),
    "aq-squares": add_up(on_places(aq_place, square)),
    "nq": add_up(on_places(nq_place, lambda n: n)),
    "qwerty": add_up(letters_only(lambda ch: nq_place(ch) - 9)),
    "nq-primes": add_up(on_places(nq_place, prime)),
    "nq-squares": add_up(on_places(nq_place, square)),
    "nq-trigonal": add_up(on_places(nq_place, triangle)),
    "synx": synx,
    "unun": lambda t: synx(t) + aq(t),
    "vaxen": lambda t: synx(t) - aq(t),
    "ba-denovated": lambda t: add_up(atlantean)(t) // 9,
    "satanic": add_up(letters_only(lambda ch: LETTERS.index(ch) + 36)),
    "standard": add_up(letters_only(standard)),
    "reduction": add_up(letters_only(reduction)),
    "based-atlanteanism": add_up(atlantean, brackets=False),
    # digits keep their value and a counts nothing; b takes the first divisor of 1296
    "div-1296": add_up(lambda ch: int(ch) if ch.isdigit() else 0 if ch == "a" else nth_divisor(1296, LETTERS.index(ch)), brackets=False),
    # 0 counts nothing; 1 takes the first divisor of 5184
    "div-5184": add_up(lambda ch: 0 if ch == "0" else nth_divisor(5184, aq_place(ch)), brackets=False),
    "xc": lambda t: xenocurrent(t, False),
    "xca": lambda t: xenocurrent(t, True),
}


# ————— plexenomy: 0 is the prime 2, (x) is the x-th prime, largest first —————
CAP = 5_000_000
sieve = bytearray([1]) * (CAP + 1)
sieve[0] = sieve[1] = 0
for i in range(2, int(CAP ** 0.5) + 1):
    if sieve[i]:
        sieve[i * i::i] = bytes(len(range(i * i, CAP + 1, i)))
which, seen = {}, 0
for i, yes in enumerate(sieve):
    if yes:
        seen += 1
        which[i] = seen


def plexenomy(n):
    if n < 2:
        return str(n)
    out, d = [], 2
    while n > 1:
        while n % d == 0:
            out.append("0" if d == 2 else f"({plexenomy(which[d])})" if d in which else f"[{d}]")
            n //= d
        d = d + 1 if d * d <= n else n
    return "".join(reversed(out))


def main():
    if len(sys.argv) > 1:
        for key, count in CIPHERS.items():
            print(f"{key:20} {count(sys.argv[1])}")
        return
    run = "\n".join(plexenomy(n) for n in range(1, 30001))
    fixture = {
        "made": "scripts/cipher-fixture.py",
        "phrases": [{"text": t, "values": {k: count(t) for k, count in CIPHERS.items()}} for t in PHRASES],
        "plexenomy": {str(n): plexenomy(n) for n in NUMBERS},
        "plexenomyRun": {"to": 30000, "sha256": hashlib.sha256(run.encode()).hexdigest()},
    }
    out = Path(__file__).resolve().parent.parent / "test/fixtures/ciphers.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fixture, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(PHRASES)} phrases in {len(CIPHERS)} ciphers, {len(NUMBERS)} numbers in plexenomy: {out}")


if __name__ == "__main__":
    main()
