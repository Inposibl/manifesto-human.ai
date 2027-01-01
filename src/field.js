// Two fields of short strokes meet. Where they overlap a third pattern forms, and it stays after they part.
export const W = 40, H = 28, DX = 20, DY = 18;
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const diamond = (x, y, cx, r) => Math.abs(x - cx) / r + Math.abs(y - (H - 1) / 2) / r;

// p runs from 0 (apart) through 0.5 (overlapping) to 1 (apart again).
export function cells(p) {
  const near = ease(p < 0.5 ? p / 0.42 : (1 - p) / 0.42);
  const ax = 9 + 6.5 * near, bx = W - 1 - ax, r = 12.6;
  const met = p < 0.5 ? near : 1;
  const mx = (W - 1) / 2;
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = diamond(x, y, ax, r) < 1, b = diamond(x, y, bx, r) < 1;
    // The third pattern covers what the two fields shared at their closest point.
    const shared = Math.abs(x - mx) + Math.abs(y - (H - 1) / 2);
    const third = met > 0 && shared < 8.1 && (p >= 0.5 || (a && b));
    const ring = Math.round(shared) % 2;
    if (third) out.push([x, y, ring ? 45 : -45, 2]);
    else if (a) out.push([x, y, 90, 1]);
    else if (b) out.push([x, y, 0, 3]);
    else out.push([x, y, 0, 0]);
  }
  return out;
}

const LEN = [5, 7, 7.5, 7.5];
export function segment([x, y, deg, kind]) {
  const r = (deg * Math.PI) / 180, l = LEN[kind], cx = x * DX + DX / 2, cy = y * DY + DY / 2;
  return [cx - Math.cos(r) * l, cy - Math.sin(r) * l, cx + Math.cos(r) * l, cy + Math.sin(r) * l];
}
