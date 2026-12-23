// Making the page behave on a phone: no zooming, SPIN always in view, and no
// scrolling when everything already fits.
import { $, isIOS, isIPad, isStandalone, visibleHeight } from "./env.js";
import { stage } from "./stage.js";

const app = $(".app"), spinBtn = $("#spinBtn");
const wrap = stage.querySelector(".wheel-wrap");

function onScreenChange(fn) {
  const later = () => requestAnimationFrame(fn);
  addEventListener("resize", later);
  window.visualViewport?.addEventListener("resize", later);
}

// Zoom is blocked on purpose, so kids don't zoom by accident
// (iOS ignores user-scalable=no).
function blockZoom() {
  for (const ev of ["gesturestart", "gesturechange", "gestureend", "dblclick"]) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
}

// bottom of the last real content on the page (its bottom padding is just air)
function contentBottom() {
  let bottom = 0;
  for (const el of document.querySelectorAll(".app > *, .play > *, .panel > *")) {
    const r = el.getBoundingClientRect(); // all zeros for hidden or display:contents
    if (r.height) bottom = Math.max(bottom, r.bottom + scrollY);
  }
  return bottom;
}

// room kept free below SPIN: the floating Safari toolbar / home indicator
function roomBelowSpin() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);visibility:hidden";
  document.body.appendChild(probe);
  const safe = probe.getBoundingClientRect().height;
  probe.remove();
  // iPhone Safari's bottom bar floats over the page; iPad Safari's
  // toolbar is at the top, so it only needs a little breathing room
  const floatingBar = isIOS && !isIPad && !isStandalone && innerWidth <= innerHeight;
  return safe + (floatingBar ? 64 : 18);
}

// ---------- fit the screen: SPIN always visible without scrolling ----------
// Safari's toolbars cover part of the screen (on newer iPhones the bottom
// bar floats over the page), so measure what's really visible and size the
// wheel to leave SPIN in view with room to spare. Only refit when the width
// changes or the visible area shrinks, so the wheel doesn't jump around
// while Safari's bars collapse and expand during scrolling.
let lastW = 0, lastH = Infinity, busy = false, pending = false;

function fit(force) {
  if (busy) { pending = true; return; }
  const vw = document.documentElement.clientWidth, vh = visibleHeight();
  if (!force && vw === lastW && vh >= lastH) return;
  lastW = vw; lastH = vh;
  // phones: up to 300px; tablets/desktop: as big as the column allows
  const twoCol = getComputedStyle(app).display === "grid";
  const maxW = !twoCol && vw < 600 ? Math.min(vw * 0.76, 300) : Math.min((stage.clientWidth - 32) * 0.86, 520);
  const minW = 130;
  const cur = wrap.getBoundingClientRect().width;
  // keep both the wheel area and SPIN on screen (SPIN is below the wheel
  // on phones in portrait; beside it in landscape)
  const spinBottom = spinBtn.getBoundingClientRect().bottom + scrollY + 8; // + 3D edge
  const stageBottom = stage.getBoundingClientRect().bottom + scrollY;
  const over = Math.max(spinBottom, stageBottom) + roomBelowSpin() - vh;
  const size = Math.round(Math.max(minW, Math.min(maxW, cur - over)));
  wrap.style.width = size + "px";
  // if only a little of the page is below the screen, shrink the wheel a
  // bit more so the whole page fits and nothing needs scrolling
  const spill = contentBottom() + 12 - vh;
  if (spill > 0 && size - spill >= Math.max(minW, maxW * 0.5)) {
    wrap.style.width = Math.round(size - spill) + "px";
    if (contentBottom() + 12 - vh > 1) wrap.style.width = size + "px"; // didn't help (other column)
  }
}

// hold resizing while the wheel is moving, and catch up afterwards
export function holdFit() { busy = true; }
export function releaseFit() {
  busy = false;
  if (pending) { pending = false; fit(true); }
}

function initFit() {
  onScreenChange(() => fit(false));
  addEventListener("orientationchange", () => setTimeout(() => fit(true), 300));
  // fit now, and again once the rounded font has loaded (it changes heights)
  requestAnimationFrame(() => fit(true));
  document.fonts?.ready.then(() => fit(true));
}

// ---------- no scrolling when everything already fits ----------
// If the whole app is on screen, lock the page so it can't be dragged or
// rubber-banded (especially as a Home Screen app). Rechecked whenever the
// layout or the screen changes; if content ever doesn't fit, it scrolls.
function initScrollLock() {
  let locked = false;
  const check = () => {
    const fits = contentBottom() <= visibleHeight() + 1;
    if (fits === locked) return;
    locked = fits;
    document.documentElement.classList.toggle("fits", fits);
    if (fits) scrollTo(0, 0);
  };
  new ResizeObserver(() => requestAnimationFrame(check)).observe(app);
  onScreenChange(check);
  // older iOS ignores overflow:hidden for touch drags: block them while locked
  document.addEventListener("touchmove", (e) => { if (locked && e.cancelable) e.preventDefault(); }, { passive: false });
  requestAnimationFrame(check);
}

export function initScreen() {
  blockZoom();
  initFit();
  initScrollLock();
}
