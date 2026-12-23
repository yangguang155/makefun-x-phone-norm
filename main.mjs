// Fastest phone normalizer (Node standard library only).
//
// Reads the only file in $MAKEFUN_INPUT_DIR (fallback /input), one messy
// phone number per line, and writes one line per input line to the matching
// file in $MAKEFUN_OUTPUT_DIR (fallback /output): the E.164 form
// (+calling-code + national number) or INVALID.
//
// One pass over the raw input bytes into a preallocated output buffer; no
// per-line strings, no regular expressions. Each line is read by the seven
// steps of the brief:
//
//   1. Extension: the first letter or # starts a tail that must be exactly
//      a marker (x, ext, ext., extension, #, any letter case), blanks,
//      1-6 digits, blanks. A good tail is dropped; any other tail is
//      INVALID.
//   2. Characters: the number part may hold digits, one + (with no digit
//      before it) and noise (space, tab, - . / and round brackets).
//      Anything else, a second +, or no digit at all is INVALID.
//   3. Prefix: + means calling code follows; else 00 or 011 is dropped
//      and a calling code follows; else a leading 0 is INVALID; else
//      exactly ten digits starting 2-9 are a North American number
//      (+1 and the ten digits); else a calling code follows as if +.
//   4. Calling code: one of the 46 codes in the table below (no code is
//      a prefix of another), looked up by the first three digits.
//   5. Trunk: where the table gives trunk 0 and the national part starts
//      with 0, that one 0 is dropped.
//   6. National number: its length must be one the table allows; it must
//      not start with 0 except under +39 (Italy keeps its 0); under +1
//      it must start 2-9.
//   7. Answer: +, calling code, national number.
//
// The scan is in two phases per line. The number part is read by a tight
// loop that collects digits and stops at the LF, at a letter or # (the
// extension tail, checked by a small state machine), or at a character
// that settles INVALID (the rest of the line is then skipped). A CR only
// ever stands before the LF of a CR LF ending, so the number loop treats
// it as noise and the tail loop stops at it; it is never part of a line.
//
// The table is [calling code, trunk 0?, allowed national lengths]. It is
// expanded at startup into a 1000-entry lookup indexed by the first three
// digits of the number (a 1-digit code fills 100 slots, a 2-digit code
// 10, a 3-digit code 1; the codes are prefix-free so slots never clash).
// Each entry packs: code length (bits 0-1), trunk flag (bit 2), Italy
// flag (bit 3), North American flag (bit 4), and a length mask whose
// bit L is set when a national number of L digits is allowed (bits 5+).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const TABLE = [
  [1, 0, [10]], [20, 1, [8, 9, 10]], [27, 1, [9]], [30, 0, [10]],
  [31, 1, [9]], [32, 1, [8, 9]], [33, 1, [9]], [34, 0, [9]],
  [39, 0, [6, 7, 8, 9, 10, 11]], [40, 1, [9]], [41, 1, [9]],
  [44, 1, [9, 10]], [45, 0, [8]], [46, 1, [7, 8, 9]], [47, 0, [8]],
  [48, 0, [9]], [49, 1, [6, 7, 8, 9, 10, 11]], [51, 1, [8, 9]],
  [52, 0, [10]], [55, 1, [10, 11]], [56, 0, [9]], [60, 1, [8, 9, 10]],
  [61, 1, [9]], [64, 1, [8, 9, 10]], [65, 0, [8]], [66, 1, [8, 9]],
  [81, 1, [9, 10]], [82, 1, [8, 9, 10]], [84, 1, [9, 10]],
  [86, 1, [10, 11]], [90, 1, [10]], [91, 1, [10]], [92, 1, [9, 10]],
  [94, 1, [9]], [212, 1, [9]], [234, 1, [8, 10]], [254, 1, [9]],
  [351, 0, [9]], [353, 1, [7, 8, 9]], [380, 1, [9]], [420, 0, [9]],
  [852, 0, [8]], [886, 1, [8, 9]], [966, 1, [9]], [971, 1, [8, 9]],
  [972, 1, [8, 9]],
];

const LOOKUP = new Int32Array(1000);
for (const [code, trunk, lengths] of TABLE) {
  const codeLen = code < 10 ? 1 : code < 100 ? 2 : 3;
  let mask = 0;
  for (const len of lengths) mask |= 1 << len;
  const entry = codeLen | (trunk << 2) | ((code === 39) << 3) |
    ((code === 1) << 4) | (mask << 5);
  const span = codeLen === 1 ? 100 : codeLen === 2 ? 10 : 1;
  const base = code * span;
  for (let k = 0; k < span; k++) LOOKUP[base + k] = entry;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Answers run shorter than the messy input lines (about 0.59 of the
// input bytes on the practice test), so 5/8 of the input size nearly
// always holds the whole output; the buffer doubles if a test of mostly
// empty lines (8 output bytes for 1 input byte) needs more.
let out = Buffer.allocUnsafe(Math.max(1024, (n * 5) >> 3));
let op = 0;

// Digits of the current line's number part, as ASCII bytes. A line holds
// at most 64 characters, so 64 slots always suffice.
const digits = new Uint8Array(64);

let i = 0;
while (i < n) {
  if (op + 16 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, op);
    out = bigger;
  }

  let nd = 0;     // digits collected
  let hasPlus = 0;
  let bad = 0;
  let end = n;    // index of this line's LF, or n at end of file

  // Number part: digits, one +, noise. Stops at the LF, at a letter or
  // # (the extension tail), or at a character that settles INVALID.
  let j = i;
  for (; j < n; j++) {
    const c = buf[j];
    if (c >= 48 && c <= 57) {
      digits[nd++] = c;
    } else if (c === 32 || c === 45 || c === 46 || c === 9 ||
               c === 47 || c === 40 || c === 41 || c === 13) {
      // noise: space, hyphen, dot, tab, slash, brackets, and the CR
      // of a CR LF ending
    } else if (c === 43) { // +
      if (hasPlus || nd > 0) bad = 1;
      hasPlus = 1;
    } else {
      break;
    }
  }

  if (j >= n || buf[j] === 10) {
    end = j;
  } else if (buf[j] === 35 || buf[j] === 120 || buf[j] === 88 ||
             buf[j] === 101 || buf[j] === 69) {
    // Extension tail from j to the end of the line. States 1-9 are
    // inside an e/ext/extension marker (one expected letter each);
    // state 3 is "ext" read, where a dot completes "ext.", an e
    // continues "extension", and a blank or digit means the marker
    // was plain "ext". State 10: marker done, blanks before the
    // extension digits. State 11: extension digits. State 12: blanks
    // after them. State 13: bad tail, scan to the LF only.
    let state = (buf[j] === 101 || buf[j] === 69) ? 1 : 10;
    let extDigits = 0;
    let k = j + 1;
    for (; k < n; k++) {
      const t = buf[k];
      if (t === 10) break;
      if (t === 13) { k++; break; } // CR of a CR LF ending
      if (state === 13) {
        // bad tail: nothing more to check
      } else if (state === 10) {
        if (t >= 48 && t <= 57) { state = 11; extDigits = 1; }
        else if (t !== 32 && t !== 9) { bad = 1; state = 13; }
      } else if (state === 11) {
        if (t >= 48 && t <= 57) {
          if (++extDigits > 6) { bad = 1; state = 13; }
        } else if (t === 32 || t === 9) state = 12;
        else { bad = 1; state = 13; }
      } else if (state === 12) {
        if (t !== 32 && t !== 9) { bad = 1; state = 13; }
      } else if (state === 3) {
        if (t === 46) state = 10;
        else if (t === 101 || t === 69) state = 5;
        else if (t === 32 || t === 9) state = 10;
        else if (t >= 48 && t <= 57) { state = 11; extDigits = 1; }
        else { bad = 1; state = 13; }
      } else {
        // Expected letter (any case): e->x, ex->t, exte->n, exten->s,
        // extens->i, extensi->o, extensio->n completes "extension".
        const want = state === 1 ? 120 : state === 2 ? 116 :
          state === 5 ? 110 : state === 6 ? 115 :
          state === 7 ? 105 : state === 8 ? 111 : 110;
        if ((t | 32) !== want) { bad = 1; state = 13; }
        else state = state === 9 ? 10 : state + 1;
      }
    }
    // A tail that stops mid-marker, or with no extension digit, is bad.
    if (state !== 11 && state !== 12) bad = 1;
    end = k;
  } else {
    // Any other letter starts a tail that is no extension; any other
    // character is not noise. Either way the line is INVALID and the
    // rest of it need not be read.
    bad = 1;
    let e = j;
    while (e < n && buf[e] !== 10) e++;
    end = e;
  }

  i = end + 1;

  // Steps 3-7 on the collected digits.
  let start = -1; // index in digits where the calling code begins
  if (!bad && nd > 0) {
    if (hasPlus) {
      start = 0;
    } else if (digits[0] === 48) { // leading 0
      if (nd > 1 && digits[1] === 48) start = 2;                    // 00
      else if (nd > 2 && digits[1] === 49 && digits[2] === 49) start = 3; // 011
      // else: trunk 0 with no country named; stays INVALID
    } else if (nd === 10 && digits[0] >= 50) {
      // Ten digits starting 2-9: North American national number.
      out[op++] = 43; // +
      out[op++] = 49; // 1
      for (let k = 0; k < 10; k++) out[op++] = digits[k];
      out[op++] = 10;
      continue;
    } else {
      start = 0;
    }
  }

  let written = 0;
  if (start >= 0 && start < nd) {
    const rem = nd - start;
    const idx = (digits[start] - 48) * 100 +
      (rem > 1 ? (digits[start + 1] - 48) * 10 : 0) +
      (rem > 2 ? digits[start + 2] - 48 : 0);
    const entry = LOOKUP[idx];
    if (entry !== 0) {
      const codeEnd = start + (entry & 3);
      let natStart = codeEnd;
      // Trunk 0: drop one leading 0 of the national part.
      if ((entry & 4) !== 0 && natStart < nd && digits[natStart] === 48) {
        natStart++;
      }
      const natLen = nd - natStart;
      const mask = entry >> 5;
      // Lengths run 6-11; the bound also keeps the mask shift honest
      // for a line carrying far more digits than any national number.
      if (natLen >= 6 && natLen <= 11 && ((mask >> natLen) & 1) !== 0) {
        const first = digits[natStart];
        // National number must not start with 0 (Italy excepted);
        // under +1 it must start 2-9.
        if ((entry & 16) !== 0 ? first >= 50 :
            (entry & 8) !== 0 || first !== 48) {
          out[op++] = 43; // +
          for (let k = start; k < codeEnd; k++) out[op++] = digits[k];
          for (let k = natStart; k < nd; k++) out[op++] = digits[k];
          out[op++] = 10;
          written = 1;
        }
      }
    }
  }
  if (!written) {
    // INVALID\n
    out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
    out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, op));
