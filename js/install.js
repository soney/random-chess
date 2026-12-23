// "Add to Home Screen" banner and the offline service worker.
import { $, isIOS, isIPhone, isStandalone } from "./env.js";

export function initInstall() {
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  if (isStandalone) return;

  const banner = $("#installBanner"), steps = $("#installSteps"), addBtn = $("#installBtn");
  const link = $("#installLink"), close = $("#installClose");
  const DISMISS_KEY = "piece-picker-install-dismissed";
  const shareIcon = '<svg class="share-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/>' +
    '<path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>';
  let prompt = null;
  let dismissed = false;
  try { dismissed = localStorage.getItem(DISMISS_KEY) === "1"; } catch {}

  function show() {
    if (prompt) {
      steps.textContent = "Opens full screen and works without internet.";
      addBtn.hidden = false;
    } else if (isIOS) {
      steps.innerHTML = isIPhone
        ? `Tap ${shareIcon} <b>Share</b> (in the <b>•••</b> menu on newer iPhones), then <b>Add to Home Screen</b>.`
        : `Tap ${shareIcon} <b>Share</b> at the top of Safari, then <b>Add to Home Screen</b>.`;
      addBtn.hidden = true;
    } else {
      steps.innerHTML = "Open your browser menu (⋮), then <b>Add to Home screen</b> or <b>Install</b>.";
      addBtn.hidden = true;
    }
    banner.hidden = false;
  }
  function hide() { banner.hidden = true; }

  link.hidden = false;
  link.addEventListener("click", () => { show(); banner.scrollIntoView({ behavior: "smooth", block: "center" }); });
  close.addEventListener("click", () => { hide(); try { localStorage.setItem(DISMISS_KEY, "1"); } catch {} });

  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    prompt = e;
    if (!dismissed || !banner.hidden) show();
  });
  addBtn.addEventListener("click", async () => {
    if (!prompt) return;
    prompt.prompt();
    try { await prompt.userChoice; } catch {}
    prompt = null;
    hide();
  });
  addEventListener("appinstalled", () => { hide(); link.hidden = true; });

  if (isIOS && !dismissed) show();
}
