// Reads back the text of a QR code drawn as an SVG, so that a build stops if a picture and its address differ.
// It reads clean version 3 codes (29 modules, error correction L or M), which is all this project uses.
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];
const N = 29;

export function svgModules(svg) {
  const on = [...svg.matchAll(/M(\d+),(\d+)H(\d+)V(\d+)H(\d+)z/g)].map((m) => m.slice(1).map(Number));
  const x0 = Math.min(...on.map((m) => m[0])), y0 = Math.min(...on.map((m) => m[1])), grid = Array.from({ length: N }, () => Array(N).fill(0));
  for (const [x, y, x2, y2] of on) {
    if (x2 !== x + 1 || y2 !== y + 1 || x - x0 >= N || y - y0 >= N) throw new Error('The QR drawing has an unexpected shape.');
    grid[y - y0][x - x0] = 1;
  }
  return grid;
}

export function readQr(grid) {
  const finder = (r, c) => grid.slice(r, r + 7).map((row) => row.slice(c, c + 7).join('')).join() === '1111111,1000001,1011101,1011101,1011101,1000001,1111111';
  if (!finder(0, 0) || !finder(0, N - 7) || !finder(N - 7, 0)) throw new Error('The QR code has no corner marks.');
  const format = parseInt([0, 1, 2, 3, 4].map((c) => grid[8][c]).join(''), 2) ^ 0b10101;
  const level = format >> 3, mask = MASKS[format & 7], size = { 1: 55, 0: 44 }[level];
  if (!size) throw new Error('The QR code uses an error correction level this check cannot read.');
  const fixed = (r, c) => (r < 9 && (c < 9 || c >= N - 8)) || (r >= N - 8 && c < 9) || r === 6 || c === 6 || (Math.abs(r - 22) < 3 && Math.abs(c - 22) < 3);
  let bits = '';
  for (let right = N - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let k = 0; k < N; k++) for (const c of [right, right - 1]) { const r = up ? N - 1 - k : k; if (!fixed(r, c)) bits += grid[r][c] ^ (mask(r, c) === 0 ? 1 : 0); }
  }
  const take = (n) => { const v = parseInt(bits.slice(0, n), 2); bits = bits.slice(n); return v; };
  bits = bits.slice(0, size * 8);
  if (take(4) !== 4) throw new Error('The QR code does not hold plain text.');
  const length = take(8), text = Array.from({ length }, () => String.fromCharCode(take(8))).join('');
  if (take(Math.min(4, bits.length)) || text.length !== length) throw new Error('The QR code holds more than one piece of text.');
  return text;
}
