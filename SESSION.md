# Session notes

## Metric

Fastest: pass every hidden test (10 tests, 46,800–57,200 lines each,
1.9 s wall cap per test including Node startup), then least CPU time
over repeated timed runs net of a do-nothing null entry. So startup
cost counts alongside per-line work: `main.ts` is a one-line import of
`main.mjs` (the rules note type stripping a whole program in `main.ts`
costs measurably more CPU than importing an `.mjs`), the only import is
`node:fs`, and the 46-row calling-code table expands into a
1000-entry first-three-digits lookup at startup.

## Build rounds

Bench input: the 52,000-line practice test ×10 with digits mutated
(520,000 lines, 9.7 MB), so formats match the hidden mix. Core timings
are in-process process-CPU medians over interleaved rounds on a
throttled shared VM (absolute numbers are local only; the ordering is
what was used). Whole-program timings include Node startup on the
same bench file.

Round 1 — single state machine over all bytes, line bounds from
`Buffer.indexOf` per line, output buffer sized to the input:
core ≈ 266 ms CPU per 520k lines (≈1.95M lines/CPU-second);
whole program via `main.ts` ≈ 647 ms CPU median.

Round 2 — variants measured against round 1's core:
byte-class table (slower), `out.set()`/`writeUInt32LE` output (much
slower), digit-run consumption (slower), no-`indexOf` single loop
(faster), dead-state skip instead of break+`indexOf` on bad lines
(faster), two-phase scan — tight number-part loop, extension-tail
state machine only when a letter/`#` appears, manual skip of bad
lines (fastest), CR treated as noise in the number loop (faster),
output buffer 5/8 of input size with doubling growth (faster).
Final core ≈ 197 ms CPU per 520k lines (≈2.6M lines/CPU-second,
~26% less core CPU than round 1); whole program via `main.ts`
≈ 618 ms CPU median on the bench file, the rest being Node startup
on this VM (a do-nothing entry measures ≈310–370 ms CPU here).
All-in-`main.ts` measured ≈737 ms, confirming the import shape.

## Verification

- Public examples ex1/ex2/ex3 and the 52,000-line practice test:
  byte-identical to the kit's expected outputs.
- Differential test: 200,069 generated lines (seeded generator —
  every calling code at allowed ±2 lengths, all prefix forms including
  doubled/other-country prefixes, trunk plain/`(0)`/doubled/absent,
  Italy zeros, North American shapes, all extension markers in mixed
  case plus broken tails, bad characters, stray `+`, random digit
  strings up to 64 digits, character soup, empty/blank lines, mixed
  LF and CR LF endings) compared line by line against a slow
  reference implementation written independently from the seven steps:
  0 disagreements.
- Boundary cases: 69 hand-derived lines with expected answers (empty
  and blank lines, extension markers and 6-vs-7-digit extensions,
  second `+`, `+` after a digit, `00`/`011`/double prefixes, trunk
  drop vs no-trunk vs Italy, length edges for +39/+49/+234/+852,
  North American 2–9 rule, 40- and 64-digit lines): 69/69.
