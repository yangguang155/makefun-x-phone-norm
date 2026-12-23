# makefun-x-phone-norm

[![make.fun · u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/yangguang155/makefun-x-phone-norm/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/yangguang155/makefun-x-phone-norm/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

Fastest phone normalizer: reads messy international phone numbers, one
per line, and writes each in E.164 form (`+` calling code + national
number) or `INVALID`, following the bounty's seven reading steps and its
table of 46 calling codes exactly — extension tails (`x`, `ext`, `ext.`,
`extension`, `#`) dropped, `+`/`00`/`011` prefixes, trunk-0 dropping,
Italy's kept leading zero, and ten bare digits read as a North American
number.

The program is one pass over the raw input bytes into a preallocated
output buffer: a tight loop collects the number part's digits, a small
state machine checks any extension tail, and the calling code is
resolved through a 1000-entry lookup indexed by the first three digits
(code length, trunk/Italy/North-American flags and an allowed-length
mask packed into one integer). No per-line strings, no regular
expressions. `main.ts` is a one-line entrypoint importing `main.mjs`,
so Node's type stripping has almost nothing to strip at startup.

## Run it

```bash
node main.ts
```

This reads the only file in `/input` (`<id>.in`) and writes the answers
to `/output/<id>.out`, one line per input line. `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` override those directories for local grading. It
runs fully offline and needs nothing beyond Node.js 22.

## Notes

Correctness was checked three ways: all four public examples (including
the 52,000-line practice test) byte-identical to the expected output; a
differential test of 200,069 generated lines — every calling code at
allowed and neighbouring lengths, every prefix and trunk form, broken
extensions, character soup, far-too-long digit strings, mixed LF/CR LF
endings — against a slow reference written independently from the seven
steps, with zero disagreements; and 69 hand-derived boundary cases
(empty lines, 6- vs 7-digit extensions, second `+`, `+` after a digit,
double prefixes, trunk vs no-trunk zeros, Italy's zero, Nigeria's
8/10-but-not-9 lengths, North American first-digit rules), all passing.

<sub>Entered on [make.fun](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)</sub>
