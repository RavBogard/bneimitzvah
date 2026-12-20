/**
 * A small QR encoder for the device code's link (2026-12-20): byte mode, error correction M, versions 1 to 10 (up to 213 bytes), the
 * mask chosen by the standard's penalty rules (ISO/IEC 18004). No dependency; the tests check it against vectors from a reference encoder.
 * `qrMatrix` gives rows of dark (true) and light (false) modules without the quiet zone; `qrPath` gives one SVG path for the dark modules.
 */

// Per version, error correction M: [EC codewords per block, [block count, data codewords per block][]].
const BLOCKS: readonly (readonly [number, readonly (readonly [number, number])[]])[] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
const ALIGNMENT: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
export const QR_MAX_BYTES = 213;

// GF(256) with the QR polynomial 0x11d.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const multiply = (a: number, b: number) => a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];

function generator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= multiply(poly[j], EXP[i]); }
    poly = next;
  }
  return poly;
}
function remainder(data: readonly number[], degree: number): number[] {
  const gen = generator(degree), out = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ out[0];
    out.shift(); out.push(0);
    for (let i = 0; i < degree; i++) out[i] ^= multiply(gen[i + 1], factor);
  }
  return out;
}

const dataCapacity = (version: number) => BLOCKS[version - 1][1].reduce((sum, [count, size]) => sum + count * size, 0);
const size = (version: number) => version * 4 + 17;

/** The codewords for `bytes` in the smallest version that holds them: data and error correction, interleaved. */
function codewords(bytes: Uint8Array): { version: number; words: number[] } {
  let version = 1;
  // Mode (4 bits) + length (8 bits up to version 9, 16 from version 10) + 8 bits a byte.
  while (version <= 10 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataCapacity(version) * 8) version++;
  if (version > 10) throw new RangeError("Too long for a QR code here");
  const capacity = dataCapacity(version) * 8, bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  for (let pad = 0; data.length < capacity / 8; pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const [ec, groups] = BLOCKS[version - 1], blocks: number[][] = [], checks: number[][] = [];
  let offset = 0;
  for (const [count, length] of groups) for (let i = 0; i < count; i++) { const block = data.slice(offset, offset + length); offset += length; blocks.push(block); checks.push(remainder(block, ec)); }
  const words: number[] = [], longest = Math.max(...blocks.map(block => block.length));
  for (let i = 0; i < longest; i++) for (const block of blocks) if (i < block.length) words.push(block[i]);
  for (let i = 0; i < ec; i++) for (const check of checks) words.push(check[i]);
  return { version, words };
}

type Grid = { dark: boolean[][]; fixed: boolean[][] };
function blank(n: number): Grid {
  return { dark: Array.from({ length: n }, () => new Array<boolean>(n).fill(false)), fixed: Array.from({ length: n }, () => new Array<boolean>(n).fill(false)) };
}
function functionPatterns(version: number): Grid {
  const n = size(version), grid = blank(n);
  const set = (x: number, y: number, dark: boolean) => { grid.dark[y][x] = dark; grid.fixed[y][x] = true; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, ring !== 2 && ring !== 4);
    }
  }
  for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  const centers = ALIGNMENT[version - 1];
  for (const cy of centers) for (const cx of centers) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // Reserve the format areas (written per mask) and the dark module.
  for (let i = 0; i < 9; i++) { grid.fixed[8][i] = true; grid.fixed[i][8] = true; }
  for (let i = 0; i < 8; i++) { grid.fixed[8][n - 1 - i] = true; grid.fixed[n - 1 - i][8] = true; }
  set(8, n - 8, true);
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, dark); set(b, a, dark);
    }
  }
  return grid;
}
function placeData(grid: Grid, words: readonly number[]) {
  const n = grid.dark.length;
  let index = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < n; vertical++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? n - 1 - vertical : vertical;
      if (grid.fixed[y][x]) continue;
      grid.dark[y][x] = index < words.length * 8 && ((words[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
      index++;
    }
  }
}
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];
function applyMask(grid: Grid, mask: number): boolean[][] {
  return grid.dark.map((row, y) => row.map((dark, x) => grid.fixed[y][x] ? dark : dark !== MASKS[mask](x, y)));
}
function writeFormat(dark: boolean[][], mask: number) {
  const n = dark.length, data = (0b00 << 3) | mask; // M is 00.
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412, bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) dark[i][8] = bit(i);
  dark[7][8] = bit(6); dark[8][8] = bit(7); dark[8][7] = bit(8);
  for (let i = 9; i < 15; i++) dark[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) dark[8][n - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) dark[n - 15 + i][8] = bit(i);
  dark[n - 8][8] = true;
}
function penalty(dark: boolean[][]): number {
  const n = dark.length;
  let score = 0;
  const lines = (get: (i: number, j: number) => boolean) => {
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && get(i, j) === get(i, j - 1)) { run++; continue; }
        if (run >= 5) score += run - 2;
        run = 1;
      }
      // Finder-like 1:1:3:1:1 with four light modules on either side (outside the symbol counts as light).
      for (let j = -4; j < n; j++) {
        const at = (k: number) => k >= 0 && k < n && get(i, k);
        const core = at(j + 4) && !at(j + 5) && at(j + 6) && at(j + 7) && at(j + 8) && !at(j + 9) && at(j + 10);
        if (!core) continue;
        if ([0, 1, 2, 3].every(k => !at(j + k)) || [11, 12, 13, 14].every(k => !at(j + k))) score += 40;
      }
    }
  };
  lines((i, j) => dark[i][j]);
  lines((i, j) => dark[j][i]);
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const c = dark[y][x];
    if (c === dark[y][x + 1] && c === dark[y + 1][x] && c === dark[y + 1][x + 1]) score += 3;
  }
  const total = dark.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  score += Math.floor(Math.abs(total * 20 - n * n * 10) / (n * n)) * 10;
  return score;
}

/** The QR modules for `text` (UTF-8, byte mode, level M), smallest version; `mask` forces a mask pattern (0 to 7) for testing. */
export function qrMatrix(text: string, mask?: number): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > QR_MAX_BYTES) throw new RangeError("Too long for a QR code here");
  const { version, words } = codewords(bytes), grid = functionPatterns(version);
  placeData(grid, words);
  let best: boolean[][] | null = null, bestScore = Infinity;
  for (const candidate of mask === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [mask]) {
    const dark = applyMask(grid, candidate);
    writeFormat(dark, candidate);
    const score = mask === undefined ? penalty(dark) : 0;
    if (score < bestScore) { best = dark; bestScore = score; }
  }
  return best!;
}

/** One SVG path (`d`) drawing every dark module as a unit square, offset by a quiet zone of `quiet` modules. */
export function qrPath(matrix: readonly (readonly boolean[])[], quiet = 4): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end++;
      parts.push(`M${x + quiet} ${y + quiet}h${end - x + 1}v1h-${end - x + 1}z`);
      x = end;
    }
  });
  return parts.join("");
}
