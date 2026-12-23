// The prize wheel.
// Flow: resting = big result piece in the middle, no wheel.
// SPIN: the big piece shrinks into the hub while the wheel's slices fan out
// and start turning. Landing: the winning piece pops, flies off the wheel
// into the middle and grows into the new big result, while the other
// slices burst outward and fade away.
import { $, reducedMotion } from "./env.js";
import { TYPES, INFO, img, setPieceVars } from "./pieces.js";
import { state, pool } from "./state.js";
import { sfx } from "./audio.js";
import { randInt } from "./random.js";
import { stage, setStage } from "./stage.js";

export const hub = $("#hub");
const wheel = $("#wheel"), pointer = $("#pointer");
const wrap = stage.querySelector(".wheel-wrap");
// The middle circle is laid out at its big "result" size and shrunk down
// for the wheel, so it is always drawn sharp and matches the flying piece.
const HERO_PCT = 66.6;            // result circle: % of the wheel's width
const HUB_SMALL = 36 / HERO_PCT;  // scale while the wheel is showing
const TOKEN_DIST = 64;      // distance of the piece circles from the centre (svg units)
let segs = [], segEls = [], rimEl = null;
let segAngle = 360, wheelAngle = 0, tokenR = 22;
let wheelShown = false;
let turning = null;   // { from, to, start, dur, rushed } while the wheel turns

// Each slice is its own layer (a div holding a small svg wedge plus the
// piece), so opening/bursting only moves layers: smooth on phones.
let openAnims = [];
export function buildWheel() {
  const kinds = pool();
  const list = kinds.length ? kinds : TYPES;
  // repeat the kinds so the wheel always has at least 5 slices
  const reps = Math.ceil(5 / list.length);
  segs = [];
  for (let r = 0; r < reps; r++) segs.push(...list);
  segAngle = 360 / segs.length;
  const R = 100, rad = (d) => ((d - 90) * Math.PI) / 180;
  const xy = (d, r) => [(Math.cos(rad(d)) * r).toFixed(2), (Math.sin(rad(d)) * r).toFixed(2)];
  tokenR = Math.min(22, TOKEN_DIST * Math.sin((segAngle * Math.PI) / 360) - 3);
  const size = tokenR / 2; // circle radius as a % of the wheel (svg is 200 wide)
  let html = "";
  segs.forEach((t, i) => {
    const a0 = i * segAngle, a1 = a0 + segAngle, mid = a0 + segAngle / 2;
    const large = segAngle > 180 ? 1 : 0;
    const path = `M 0 0 L ${xy(a0, R).join(" ")} A ${R} ${R} 0 ${large} 1 ${xy(a1, R).join(" ")} Z`;
    const m = (mid * Math.PI) / 180;
    const cx = 50 + Math.sin(m) * TOKEN_DIST / 2, cy = 50 - Math.cos(m) * TOKEN_DIST / 2;
    html += `<div class="slice" data-i="${i}">
      <svg viewBox="-100 -100 200 200"><path d="${path}" fill="${INFO[t].color}" />${i % 2 ? `<path d="${path}" fill="#fff" fill-opacity=".16" />` : ""}</svg>
      <div class="token" style="left:${cx - size}%;top:${cy - size}%;width:${size * 2}%;height:${size * 2}%;transform:rotate(${mid}deg)"><img src="${img(state.side, t)}" alt=""></div>
    </div>`;
  });
  // rim and pegs
  let rim = `<circle r="97" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="5" />`;
  segs.forEach((_, i) => {
    const [x, y] = xy(i * segAngle, 97);
    rim += `<circle cx="${x}" cy="${y}" r="3.2" fill="#ffcf3d" stroke="#2b2150" stroke-width="1" />`;
  });
  html += `<div class="rim"><svg viewBox="-100 -100 200 200">${rim}</svg></div>`;
  wheel.innerHTML = html;
  segEls = [...wheel.querySelectorAll(".slice")];
  rimEl = wheel.querySelector(".rim");
  if (!wheelShown) hideWheel();
  setWheel(wheelAngle);
}
function hideWheel() {
  for (const el of [...segEls, rimEl]) {
    if (!el) continue;
    el.style.opacity = 0;
    el.getAnimations().forEach((a) => a.cancel());
  }
}
function setWheel(a) { wheelAngle = a; wheel.style.transform = `rotate(${a}deg)`; }
// which slice is under the pointer (at the top) for a given rotation
const segAt = (a) => Math.floor((((-a % 360) + 360) % 360) / segAngle) % segs.length;
function flickPointer() {
  pointer.animate(
    [{ transform: "rotate(0)" }, { transform: "rotate(-24deg)" }, { transform: "rotate(0)" }],
    { duration: 140, easing: "ease-out" });
}
function setHub(scale, opacity, dur = 0, easing = "cubic-bezier(.2,.8,.2,1)") {
  hub.style.transition = dur ? `transform ${dur}ms ${easing}, opacity ${dur}ms ease` : "none";
  hub.style.transform = `scale(${scale})`;
  hub.style.opacity = opacity;
  if (!dur) void hub.offsetWidth;
}
// resting state: just the big piece in the middle
export function showResting() {
  wheelShown = false;
  hideWheel();
  stage.classList.add("resting");
  stage.classList.remove("spinning", "revealing", "won", "rays");
  setHub(1, 1);
}

// big piece shrinks into the hub; slices fan out from the middle
export async function openWheel() {
  wheelShown = true;
  stage.classList.remove("resting", "won", "rays", "revealing");
  for (const el of [...segEls, rimEl]) { el.getAnimations().forEach((a) => a.cancel()); el.style.opacity = ""; el.style.transform = ""; }
  segEls.forEach((el) => { el.querySelector(".token").style.opacity = ""; });
  if (reducedMotion()) { setHub(HUB_SMALL, 1); return; }
  setHub(HUB_SMALL, 1, 380, "cubic-bezier(.3,1.5,.5,1)");
  sfx.unfurl();
  const n = segEls.length, spread = 240;
  openAnims = [];
  segEls.forEach((el, i) => {
    const delay = (i * spread) / n;
    openAnims.push(el.animate(
      [{ transform: "rotate(-80deg) scale(0.01)" }, { transform: "rotate(0deg) scale(1)" }],
      { duration: 420, delay, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "backwards" }));
    openAnims.push(el.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 160, delay, easing: "linear", fill: "backwards" }));
  });
  openAnims.push(rimEl.animate(
    [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "scale(1)" }],
    { duration: spread + 420, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  await Promise.all(openAnims.map((a) => a.finished.catch(() => {})));
  openAnims = [];
}

// ---------- turning ----------
const easeOutSpin = (t) => 1 - Math.pow(1 - t, 2.8);

// Turn until a slice showing `final` is under the pointer. Calls
// onSlice(type, progress) whenever a new slice passes the pointer.
export async function turnTo(final, onSlice) {
  // pick one of the slices showing that piece, and a spot inside it
  const slots = segs.map((t, i) => (t === final ? i : -1)).filter((i) => i >= 0);
  const slot = slots[randInt(slots.length)];
  const local = slot * segAngle + segAngle * (0.2 + 0.6 * (randInt(1000) / 1000));
  setWheel(((wheelAngle % 360) + 360) % 360);
  const base = wheelAngle + 360 * (reducedMotion() ? 1 : 3);
  const to = base + ((((-local - base) % 360) + 360) % 360);

  let seg = segAt(wheelAngle);
  turning = { from: wheelAngle, to, start: performance.now(), dur: reducedMotion() ? 800 : 1900 + randInt(400), rushed: false };
  await new Promise((resolve) => {
    const frame = (ts) => {
      const t = Math.min(1, Math.max(0, (ts - turning.start) / turning.dur));
      setWheel(turning.from + (turning.to - turning.from) * easeOutSpin(t));
      const cur = segAt(wheelAngle);
      if (cur !== seg) {
        seg = cur;
        flickPointer();
        onSlice(segs[seg], turning.rushed ? 1 : t);
      }
      if (t < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  const { rushed } = turning;
  turning = null;
  return { slot, rushed };
}

// Quick spin: finish the running spin fast. False if there's nothing to hurry.
export function hurry() {
  if (!turning || turning.rushed) return false;
  openAnims.forEach((a) => a.finish());
  const left = turning.to - wheelAngle;
  Object.assign(turning, {
    rushed: true,
    from: wheelAngle,
    to: wheelAngle + Math.min(left, 360 + (((left % 360) + 360) % 360)),
    start: performance.now(),
    dur: 320,
  });
  return true;
}

// ---------- landing ----------
// One continuous move: the winner pops up and swoops into the middle,
// growing; the other slices burst away; the rays grow out as it arrives;
// onImpact() (confetti, fanfare, name) fires as it hits the middle, while
// it is still overshooting and settling.
export async function revealWinner(final, slot, rushed, onImpact) {
  const k = rushed ? 0.55 : 1;
  const g = segEls[slot], token = g.querySelector(".token");
  setPieceVars(stage, final);
  stage.style.setProperty("--burst-color", INFO[final].color);
  if (reducedMotion()) { setStage(final); showResting(); stage.classList.add("rays"); onImpact(); return; }

  // where the winning circle is on screen, relative to the wheel's centre
  const W = wrap.clientWidth, u = W / 200;
  const screenDeg = (slot + 0.5) * segAngle + wheelAngle;
  const th = (screenDeg * Math.PI) / 180;
  const dx = Math.sin(th) * TOKEN_DIST * u, dy = -Math.cos(th) * TOKEN_DIST * u;
  const heroD = (W * HERO_PCT) / 100;
  const s0 = (tokenR * 2 * u) / heroD;
  const rot0 = ((screenDeg % 360) + 540) % 360 - 180; // turn the short way upright

  // a copy of the piece (same look as the big result circle) takes over
  const fly = document.createElement("div");
  fly.className = "flyer";
  Object.assign(fly.style, { width: heroD + "px", height: heroD + "px", left: (W - heroD) / 2 + "px", top: (W - heroD) / 2 + "px" });
  fly.innerHTML = `<div class="hub-face"><img src="${img(state.side, final)}" alt=""></div>`;
  wrap.appendChild(fly);
  token.style.opacity = 0;

  const dur = 980 * k, IMPACT = 0.74;
  stage.classList.add("resting", "revealing"); // pointer, rim ring and text ease away
  setHub(HUB_SMALL * 0.6, 0, 220 * k);
  sfx.pop();
  setTimeout(() => sfx.whoosh(1 / k), dur * 0.12);

  // pop up in place -> swoop on a curve -> hit the middle -> overshoot -> settle
  const px = -dy * 0.45, py = dx * 0.45;
  const T = (x, y, r, sc) => `translate(${x}px, ${y}px) rotate(${r}deg) scale(${sc})`;
  const flight = fly.animate([
    { transform: T(dx, dy, rot0, s0), easing: "cubic-bezier(.3,1.7,.6,1)" },
    { transform: T(dx * 1.06, dy * 1.06, rot0, s0 * 1.45), offset: 0.14, easing: "cubic-bezier(.45,0,.55,1)" },
    { transform: T(dx * 0.45 + px, dy * 0.45 + py, rot0 * 0.35 - 14, s0 + (1 - s0) * 0.55), offset: 0.46, easing: "cubic-bezier(.25,.6,.35,1)" },
    { transform: T(0, 0, 7, 1.1), offset: IMPACT, easing: "cubic-bezier(.4,0,.5,1)" },
    { transform: T(0, 0, -2.5, 0.97), offset: 0.88, easing: "cubic-bezier(.4,0,.5,1)" },
    { transform: T(0, 0, 0, 1) },
  ], { duration: dur, fill: "forwards" });

  // the other slices burst outward, nearest to the winner first
  const n = segEls.length, each = 460 * k, stagger = 45 * k, lead = 90 * k;
  const burst = segEls.map((el, i) => {
    if (i === slot) return el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320 * k, delay: lead, easing: "ease-out", fill: "both" });
    let d = Math.abs(i - slot); d = Math.min(d, n - d);
    const mid = ((i + 0.5) * segAngle * Math.PI) / 180;
    const ux = Math.sin(mid), uy = -Math.cos(mid);
    el.style.transformOrigin = `${50 + ux * 27.5}% ${50 + uy * 27.5}%`;
    const spin = (i % 2 ? 1 : -1) * 140;
    return el.animate([
      { transform: "translate(0px, 0px) rotate(0deg) scale(1)", opacity: 1 },
      { transform: `translate(${ux * 80 * u}px, ${uy * 80 * u}px) rotate(${spin}deg) scale(.4)`, opacity: 0 },
    ], { duration: each, delay: lead + d * stagger, easing: "cubic-bezier(.3,.6,.3,1)", fill: "both" });
  });
  burst.push(rimEl.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.2)" }],
    { duration: 480 * k, delay: lead, easing: "ease-out", fill: "both" }));

  // rays start growing out just before the piece arrives; then impact
  setTimeout(() => stage.classList.add("rays"), dur * (IMPACT - 0.2));
  const impact = new Promise((done) => setTimeout(() => {
    setStage(final);
    stage.classList.remove("revealing");
    stage.classList.add("won");
    onImpact();
    done();
  }, dur * IMPACT));

  // (timers can run late in a background tab, so wait for the impact too)
  await Promise.all([impact, ...[flight, ...burst].map((a) => a.finished.catch(() => {}))]);
  segEls.forEach((el) => { el.style.transformOrigin = ""; });

  // hand over from the flying copy to the big circle (they look identical)
  wheelShown = false;
  hideWheel();
  setHub(1, 1);
  fly.remove();
}
