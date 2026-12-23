// What we're running on, plus the one DOM shorthand used everywhere.
export const $ = (s) => document.querySelector(s);

export const isIPad = /iPad/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
export const isIOS = isIPad || isIPhone;
export const isStandalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => motionQuery.matches;

// height that is really visible, allowing for Safari's toolbars
export const visibleHeight = () => Math.min(window.visualViewport?.height ?? innerHeight, innerHeight);
