// Confetti made of the picked piece in lots of colors: take the white
// piece's artwork and repaint its body, keeping the black outline.
import { $, reducedMotion } from "./env.js";
import { TYPES, img } from "./pieces.js";

const COLORS = ["#ff4f8b", "#ffcf3d", "#6c4ef5", "#2fc3a1", "#2f7de1", "#f07a1a", "#e5533d", "#a855f7"];
const TINTED = Object.fromEntries(TYPES.map((t) => [t, []])); // type -> [bitmap per color]
const pixelRatio = () => Math.min(2, window.devicePixelRatio || 1);

// draw each colored piece once into a small bitmap; confetti then just
// copies bitmaps each frame instead of re-drawing vector art
async function tint(t) {
  const svg = await (await fetch(img("w", t))).text();
  const px = Math.round(48 * pixelRatio());
  for (const c of COLORS) {
    const i = new Image();
    i.onload = () => {
      const bitmap = document.createElement("canvas");
      bitmap.width = bitmap.height = px;
      bitmap.getContext("2d").drawImage(i, 0, 0, px, px);
      TINTED[t].push(bitmap);
    };
    i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replaceAll('fill="#fff"', `fill="${c}"`));
  }
}
for (const t of TYPES) tint(t).catch(() => {});

const canvas = $("#confetti"), cx = canvas.getContext("2d");
let parts = [], raf = 0, lastTs = 0;

function sizeCanvas() {
  const d = pixelRatio();
  canvas.width = innerWidth * d;
  canvas.height = innerHeight * d;
  cx.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener("resize", sizeCanvas);
sizeCanvas();

// burst out of the middle of `from`; `fallback` is used until the art is ready
export function confetti(type, from, fallback) {
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const imgs = TINTED[type].length ? TINTED[type] : [fallback];
  const n = reducedMotion() ? 14 : 70;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
    parts.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6,
      w: 22 + Math.random() * 22, rot: (Math.random() - 0.5) * 1.2, vr: (Math.random() - 0.5) * 0.2,
      life: 0, img: imgs[(Math.random() * imgs.length) | 0],
    });
  }
  if (!raf) { lastTs = 0; raf = requestAnimationFrame(frame); }
}

function frame(ts) {
  // speeds are per 1/60 s; scale by real time so 120 Hz screens look the same
  const k = lastTs ? Math.min(3, (ts - lastTs) / (1000 / 60)) : 1;
  lastTs = ts;
  const drag = 0.985 ** k;
  cx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.y < innerHeight + 40 && p.life < 260);
  for (const p of parts) {
    p.life += k;
    p.vx *= drag;
    p.vy = (p.vy + 0.22 * k) * drag;
    p.x += p.vx * k;
    p.y += p.vy * k;
    p.rot += p.vr * k;
    if (p.img.complete === false) continue;
    cx.save();
    cx.translate(p.x, p.y);
    cx.rotate(p.rot);
    cx.drawImage(p.img, -p.w / 2, -p.w / 2, p.w, p.w);
    cx.restore();
  }
  raf = parts.length ? requestAnimationFrame(frame) : 0;
}
