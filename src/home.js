import { cells, segment, W, H, DX, DY } from './field.js';

const box = document.querySelector('.field'), button = document.querySelector('.motion');
const still = matchMedia('(prefers-reduced-motion: reduce)');
if (box && button) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  const COLORS = ['#1f5560', '#22e6df', '#f3efe6', '#b4b6b0'];
  const LENGTH = 15000;
  let p = 1, last = 0, frame = 0, drawn = -1;
  const size = () => {
    const k = Math.min(2, devicePixelRatio || 1), w = box.clientWidth;
    canvas.width = Math.round(w * k); canvas.height = Math.round((w * H * DY * k) / (W * DX));
    drawn = -1;
  };
  const draw = () => {
    const k = canvas.width / (W * DX), paths = COLORS.map(() => new Path2D());
    for (const c of cells(p)) { const [a, b, x, y] = segment(c); paths[c[3]].moveTo(a, b); paths[c[3]].lineTo(x, y); }
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W * DX, H * DY);
    ctx.lineWidth = 2.1;
    paths.forEach((path, i) => { ctx.strokeStyle = COLORS[i]; ctx.stroke(path); });
  };
  const label = () => { button.textContent = frame ? t('motion.pause') : p >= 1 ? t('motion.replay') : t('motion.resume'); };
  const tick = (t) => {
    if (last) p = Math.min(1, p + Math.min(t - last, 100) / LENGTH);
    last = t;
    if (t - drawn > 40 || p === 1) { draw(); drawn = t; }
    if (p < 1) frame = requestAnimationFrame(tick); else { frame = 0; label(); }
  };
  const play = () => { if (p >= 1) p = 0; last = 0; frame = requestAnimationFrame(tick); label(); };
  const pause = () => { cancelAnimationFrame(frame); frame = 0; label(); };
  button.addEventListener('click', () => (frame ? pause() : play()));
  still.addEventListener('change', () => { if (still.matches) { pause(); p = 1; draw(); label(); } });
  addEventListener('resize', () => { size(); draw(); });
  box.append(canvas); box.classList.add('live'); button.hidden = false;
  size(); draw();
  if (still.matches) label(); else play();
}
