// Confetti made of the picked piece in lots of colors: take the white
// piece's artwork and repaint its body, keeping the black outline.
import { $, reducedMotion } from "./env.js";
import { img } from "./pieces.js";

const COLORS = ["#ff4f8b", "#ffcf3d", "#6c4ef5", "#2fc3a1", "#2f7de1", "#f07a1a", "#e5533d", "#a855f7"];
const CELL = 64;        // bitmap size of one piece
const COUNT = 40;
const FRAME = 1000 / 60;

// Small moving pieces don't need full Retina sharpness, and a full-screen
// canvas gets much cheaper with fewer pixels.
const SCALE = Math.min(1.5, window.devicePixelRatio || 1);

// One bitmap per type with the piece in every color side by side, made when
// a spin starts, so confetti only copies pixels.
const sheets = {};      // type -> canvas, once ready
const preparing = new Set();
export async function prepareConfetti(t) {
  if (preparing.has(t)) return;
  preparing.add(t);
  try {
    const svg = await (await fetch(img("w", t))).text();
    const images = await Promise.all(COLORS.map((c) => new Promise((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = fail;
      i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replaceAll('fill="#fff"', `fill="${c}"`));
    })));
    const sheet = document.createElement("canvas");
    sheet.width = CELL * COLORS.length;
    sheet.height = CELL;
    const sx = sheet.getContext("2d");
    images.forEach((i, n) => sx.drawImage(i, n * CELL, 0, CELL, CELL));
    sheets[t] = sheet;
  } catch { preparing.delete(t); /* try again next time */ }
}

const canvas = $("#confetti"), cx = canvas.getContext("2d");
let parts = [], raf = 0, lastTs = 0, slowFrames = 0;

function sizeCanvas() {
  canvas.width = innerWidth * SCALE;
  canvas.height = innerHeight * SCALE;
}
addEventListener("resize", () => { if (raf) sizeCanvas(); });

// burst out of the middle of `from`
export function confetti(type, from) {
  const sheet = sheets[type];
  if (!sheet) return;
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const n = reducedMotion() ? 14 : COUNT;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
    parts.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6,
      w: 24 + Math.random() * 22, rot: (Math.random() - 0.5) * 1.2, vr: (Math.random() - 0.5) * 0.2,
      sheet, sx: (i % COLORS.length) * CELL,
    });
  }
  if (raf) return;
  canvas.hidden = false; // out of the page the rest of the time, so it costs nothing
  sizeCanvas();
  lastTs = slowFrames = 0;
  raf = requestAnimationFrame(frame);
}

function frame(ts) {
  // speeds are per 1/60 s; scale by real time so every screen looks the same
  const ms = lastTs ? ts - lastTs : FRAME;
  const k = Math.min(3, ms / FRAME);
  lastTs = ts;
  // struggling phone: drop half of the pieces (at most a few times)
  if (ms > 28 && ms < 500 && ++slowFrames % 6 === 0 && parts.length > 12) parts = parts.filter((_, i) => i % 2);

  const drag = 0.985 ** k, bottom = innerHeight + 40;
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.clearRect(0, 0, canvas.width, canvas.height);
  parts = parts.filter((p) => p.y < bottom);
  for (const p of parts) {
    p.vx *= drag;
    p.vy = (p.vy + 0.22 * k) * drag;
    p.x += p.vx * k;
    p.y += p.vy * k;
    p.rot += p.vr * k;
    const c = Math.cos(p.rot) * SCALE, s = Math.sin(p.rot) * SCALE;
    cx.setTransform(c, s, -s, c, p.x * SCALE, p.y * SCALE);
    cx.drawImage(p.sheet, p.sx, 0, CELL, CELL, -p.w / 2, -p.w / 2, p.w, p.w);
  }
  if (parts.length) raf = requestAnimationFrame(frame);
  else { raf = 0; canvas.hidden = true; }
}
