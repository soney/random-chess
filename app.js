(() => {
  "use strict";

  // ---------- piece data ----------
  const TYPES = ["K", "Q", "R", "B", "N", "P"];
  const INFO = {
    K: { name: "King",   color: "#e0a100", hint: "One step any way. Keep him safe!" },
    Q: { name: "Queen",  color: "#d63fa0", hint: "Zooms any direction, as far as she likes!" },
    R: { name: "Rook",   color: "#e5533d", hint: "Rolls straight: up, down, or side to side." },
    B: { name: "Bishop", color: "#1fa36a", hint: "Slides along the diagonals." },
    N: { name: "Knight", color: "#2f7de1", hint: "Hops in an L, and can jump over pieces!" },
    P: { name: "Pawn",   color: "#f07a1a", hint: "Marches forward (two steps on its first move)." },
  };
  const ALL_IN = () => ({ K: true, Q: true, R: true, B: true, N: true, P: true });
  const img = (side, t) => `pieces/${side}${t}.svg`;

  // preload images so the reel never flickers
  for (const s of ["w", "b"]) for (const t of TYPES) { const i = new Image(); i.src = img(s, t); }

  // Confetti is made of the picked piece in lots of colors: take the white
  // piece's artwork and repaint its body, keeping the black outline.
  const CONFETTI_COLORS = ["#ff4f8b", "#ffcf3d", "#6c4ef5", "#2fc3a1", "#2f7de1", "#f07a1a", "#e5533d", "#a855f7"];
  const TINTED = {}; // type -> [Image per color]
  for (const t of TYPES) {
    TINTED[t] = [];
    fetch(img("w", t)).then((r) => r.text()).then((svg) => {
      TINTED[t] = CONFETTI_COLORS.map((c) => {
        const i = new Image();
        i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replaceAll('fill="#fff"', `fill="${c}"`));
        return i;
      });
    }).catch(() => {});
  }

  // ---------- state ----------
  const STORE_KEY = "piece-picker-v1";
  const defaults = () => ({
    side: "w",
    have: { w: ALL_IN(), b: ALL_IN() },
    sound: true,
    voice: true,
    history: { w: [], b: [] },
  });
  let state = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && saved.have) state = { ...defaults(), ...saved };
    else if (saved && saved.counts) {
      // older version stored piece counts: keep any kind with at least one left
      const conv = (c) => Object.fromEntries(TYPES.map((t) => [t, t === "K" || (c?.[t] ?? 1) > 0]));
      const { counts, mode, ...rest } = saved;
      state = { ...defaults(), ...rest, have: { w: conv(counts.w), b: conv(counts.b) } };
    }
  } catch (_) { /* storage unavailable, use defaults */ }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) {} };

  // ---------- elements ----------
  const $ = (s) => document.querySelector(s);
  const stage = $("#stage"), stageImg = $("#stageImg"), stageName = $("#stageName"), stageHint = $("#stageHint");
  const spinBtn = $("#spinBtn"), grid = $("#grid"), historyEl = $("#history");
  const soundBtn = $("#soundBtn"), voiceBtn = $("#voiceBtn");

  // ---------- audio (synthesized, no files) ----------
  let ctx = null;
  function audio() {
    if (!state.sound) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function tone(freq, start, dur, { type = "triangle", vol = 0.18, slide = 0 } = {}) {
    const a = audio(); if (!a) return;
    const t0 = a.currentTime + start;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    tick(p) { tone(500 + p * 700, 0, 0.06, { type: "square", vol: 0.07 }); },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(f, i * 0.09, 0.25, { vol: 0.2 }));
      tone(1046.5, 0.36, 0.6, { vol: 0.16 });
      tone(1318.5, 0.36, 0.6, { vol: 0.1 });
      for (let i = 0; i < 6; i++) tone(1800 + Math.random() * 1600, 0.45 + i * 0.06, 0.12, { type: "sine", vol: 0.05 });
    },
    up() { tone(440, 0, 0.12, { slide: 1.6, vol: 0.14 }); },
    down() { tone(520, 0, 0.18, { slide: 0.5, vol: 0.14 }); },
    nope() { tone(220, 0, 0.15, { type: "sawtooth", vol: 0.06 }); tone(180, 0.12, 0.2, { type: "sawtooth", vol: 0.06 }); },
    click() { tone(900, 0, 0.04, { type: "sine", vol: 0.08 }); },
  };
  function say(text) {
    if (!state.voice || !("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.0; u.pitch = 1.3;
      speechSynthesis.speak(u);
    } catch (_) {}
  }
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };

  // ---------- confetti ----------
  const cv = $("#confetti"), cx = cv.getContext("2d");
  let parts = [], raf = 0;
  function sizeCanvas() {
    const d = window.devicePixelRatio || 1;
    cv.width = innerWidth * d; cv.height = innerHeight * d;
    cx.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", sizeCanvas); sizeCanvas();
  function confetti(type) {
    const r = stage.querySelector(".disc").getBoundingClientRect();
    const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
    const imgs = TINTED[type].length ? TINTED[type] : [stageImg];
    const n = matchMedia("(prefers-reduced-motion: reduce)").matches ? 14 : 70;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
      parts.push({
        x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6,
        w: 22 + Math.random() * 22, rot: (Math.random() - 0.5) * 1.2, vr: (Math.random() - 0.5) * 0.2,
        life: 0, img: imgs[(Math.random() * imgs.length) | 0],
      });
    }
    if (!raf) raf = requestAnimationFrame(tickConfetti);
  }
  function tickConfetti() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.y < innerHeight + 40 && p.life < 260);
    for (const p of parts) {
      p.life++; p.vy += 0.22; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      if (!p.img.complete) continue;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
      cx.drawImage(p.img, -p.w / 2, -p.w / 2, p.w, p.w);
      cx.restore();
    }
    raf = parts.length ? requestAnimationFrame(tickConfetti) : 0;
    if (!raf) cx.clearRect(0, 0, innerWidth, innerHeight);
  }

  // ---------- randomness ----------
  function randInt(n) {
    if (window.crypto && crypto.getRandomValues) {
      const buf = new Uint32Array(1), lim = Math.floor(0x100000000 / n) * n;
      do crypto.getRandomValues(buf); while (buf[0] >= lim);
      return buf[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function pool() {
    const h = state.have[state.side];
    return TYPES.filter((t) => t === "K" || h[t]);
  }

  // ---------- rendering ----------
  function setStage(t, { name, hint } = {}) {
    stageImg.src = img(state.side, t);
    stageImg.alt = INFO[t].name;
    stage.style.setProperty("--piece-color", INFO[t].color);
    stageName.textContent = name ?? INFO[t].name;
    stageHint.textContent = hint ?? INFO[t].hint;
  }

  function renderSides() {
    document.querySelectorAll(".side-tab").forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.side === state.side)));
  }

  function renderGrid() {
    const h = state.have[state.side];
    grid.innerHTML = "";
    for (const t of TYPES) {
      const on = t === "K" || h[t];
      const card = document.createElement("button");
      card.type = "button";
      card.className = "pc" + (on ? "" : " off") + (t === "K" ? " locked" : "");
      card.dataset.type = t;
      card.setAttribute("aria-pressed", String(on));
      card.setAttribute("aria-label", `${INFO[t].name}: ${on ? "still in the game" : "all gone"}`);
      card.style.setProperty("--c", INFO[t].color);
      card.innerHTML = `
        <span class="mark" aria-hidden="true">${t === "K" ? "🔒" : on ? "✓" : "✕"}</span>
        <img src="${img(state.side, t)}" alt="">
        <span class="pc-name">${INFO[t].name}</span>`;
      grid.appendChild(card);
    }
  }

  function renderHistory() {
    historyEl.innerHTML = "";
    for (const t of state.history[state.side].slice(0, 6)) {
      const i = document.createElement("img");
      i.src = img(state.side, t); i.alt = INFO[t].name; i.title = INFO[t].name;
      historyEl.appendChild(i);
    }
  }

  function renderSettings() {
    soundBtn.setAttribute("aria-pressed", String(state.sound));
    voiceBtn.setAttribute("aria-pressed", String(state.voice));
    soundBtn.textContent = state.sound ? "🔊" : "🔇";
  }

  function renderIdle() {
    stage.classList.remove("won", "spinning");
    const last = state.history[state.side][0];
    if (last) setStage(last, { hint: "Last pick. Tap SPIN for a new one!" });
    else setStage("N", { name: "Ready?", hint: "Tap SPIN to pick a piece!" });
  }

  function renderAll() { renderSides(); renderGrid(); renderHistory(); renderSettings(); }

  // ---------- spin ----------
  const REPEAT_WINDOW_MS = 30000;
  const lastSpinAt = { w: 0, b: 0 };
  let spinning = false;
  let rush = false;   // set by a second tap while spinning: hurry to the result
  let wake = null;    // resolves the current reel delay early
  async function spin() {
    if (spinning) {
      // double-tap (or any tap mid-spin) = quick spin
      if (!rush) { rush = true; spinBtn.classList.add("rush"); wake && wake(); }
      return;
    }
    const p = pool();
    if (!p.length) { sfx.nope(); return; }
    spinning = true;
    rush = false;
    spinBtn.classList.add("busy");
    audio(); // unlock audio inside the tap (iOS)
    try { speechSynthesis && speechSynthesis.cancel(); } catch (_) {}

    // A quick second spin on the same side is less likely to land on the
    // same piece again (1/4 the usual chance), e.g. when re-spinning because
    // the last pick couldn't move.
    const now = Date.now();
    const last = state.history[state.side][0];
    const recent = last && now - lastSpinAt[state.side] < REPEAT_WINDOW_MS;
    const weights = p.map((t) => (recent && t === last && p.length > 1 ? 1 : 4));
    let roll = randInt(weights.reduce((a, b) => a + b, 0));
    let fi = 0;
    while (roll >= weights[fi]) roll -= weights[fi++];
    const final = p[fi];
    lastSpinAt[state.side] = now;
    const distinct = [...new Set(p)];
    const steps = 13 + randInt(4);
    stage.classList.remove("won");
    stage.classList.add("spinning");
    stageHint.textContent = "Spinning… (tap again to hurry)";

    let prev = null;
    for (let i = 0; i < steps; i++) {
      const progress = i / (steps - 1);
      let t;
      if (i === steps - 1) t = final;
      else {
        const choices = distinct.length > 1 ? distinct.filter((x) => x !== prev) : distinct;
        t = choices[randInt(choices.length)];
        // don't show the final piece right before landing on it
        if (i === steps - 2 && distinct.length > 2 && t === final) t = choices.find((x) => x !== final);
      }
      prev = t;
      stageImg.src = img(state.side, t);
      stage.style.setProperty("--piece-color", INFO[t].color);
      stageName.textContent = INFO[t].name;
      stageImg.style.animation = "none"; void stageImg.offsetWidth; stageImg.style.animation = "";
      sfx.tick(progress);
      if (i % 3 === 0) buzz(8);
      // ease-out: fast at first, slowing down at the end
      if (rush) {
        // skip ahead to the last few flips, played quickly
        if (i < steps - 3) i = steps - 4;
        await new Promise((r) => setTimeout(r, 40));
      } else {
        await new Promise((r) => { wake = r; setTimeout(r, 35 + Math.pow(progress, 2.6) * 250); });
        wake = null;
      }
    }

    stage.classList.remove("spinning");
    void stage.offsetWidth;
    stage.classList.add("won");
    setStage(final);
    sfx.win();
    buzz([30, 40, 60]);
    confetti(final);
    setTimeout(() => say(INFO[final].name + "!"), 350);

    const card = grid.querySelector(`.pc[data-type="${final}"]`);
    if (card) { card.classList.remove("picked"); void card.offsetWidth; card.classList.add("picked"); }

    state.history[state.side].unshift(final);
    state.history[state.side].length = Math.min(state.history[state.side].length, 10);
    save();
    renderHistory();

    spinning = false;
    rush = false;
    spinBtn.classList.remove("busy", "rush");
  }

  // ---------- events ----------
  spinBtn.addEventListener("click", spin);

  grid.addEventListener("click", (e) => {
    const card0 = e.target.closest(".pc");
    if (!card0 || spinning) return;
    const t = card0.dataset.type;
    if (t === "K") { sfx.nope(); card0.classList.remove("bump"); void card0.offsetWidth; card0.classList.add("bump"); return; }
    const h = state.have[state.side];
    h[t] = !h[t];
    h[t] ? sfx.up() : sfx.down();
    buzz(10);
    save();
    renderGrid();
    const card = grid.querySelector(`.pc[data-type="${t}"]`);
    card && card.classList.add("bump");
  });

  document.querySelectorAll(".side-tab").forEach((b) => b.addEventListener("click", () => {
    if (spinning || state.side === b.dataset.side) return;
    state.side = b.dataset.side;
    sfx.click();
    save(); renderAll(); renderIdle();
  }));


  soundBtn.addEventListener("click", () => { state.sound = !state.sound; save(); renderSettings(); sfx.click(); });
  voiceBtn.addEventListener("click", () => {
    state.voice = !state.voice; save(); renderSettings(); sfx.click();
    if (state.voice) say("Hello!");
  });

  $("#resetBtn").addEventListener("click", () => {
    if (spinning) return;
    if (!confirm("Start a new game? This puts all pieces back for both sides.")) return;
    state.have = { w: ALL_IN(), b: ALL_IN() };
    state.history = { w: [], b: [] };
    save(); sfx.up(); renderAll(); renderIdle();
  });

  // ---------- no zooming (iOS ignores user-scalable=no) ----------
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });

  // ---------- Home Screen app ----------
  if ("serviceWorker" in navigator) {
    addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  (() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (standalone) return;
    const banner = $("#installBanner"), steps = $("#installSteps"), addBtn = $("#installBtn");
    const link = $("#installLink"), close = $("#installClose");
    const DISMISS_KEY = "piece-picker-install-dismissed";
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const shareIcon = '<svg class="share-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/>' +
      '<path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>';
    let prompt = null;
    let dismissed = false;
    try { dismissed = localStorage.getItem(DISMISS_KEY) === "1"; } catch (_) {}

    function show() {
      if (prompt) {
        steps.textContent = "Opens full screen and works without internet.";
        addBtn.hidden = false;
      } else if (isIOS) {
        steps.innerHTML = `Tap ${shareIcon} <b>Share</b> (in the <b>•••</b> menu on newer iPhones), then <b>Add to Home Screen</b>.`;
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
    close.addEventListener("click", () => { hide(); try { localStorage.setItem(DISMISS_KEY, "1"); } catch (_) {} });

    addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      prompt = e;
      if (!dismissed || !banner.hidden) show();
    });
    addBtn.addEventListener("click", async () => {
      if (!prompt) return;
      prompt.prompt();
      try { await prompt.userChoice; } catch (_) {}
      prompt = null;
      hide();
    });
    addEventListener("appinstalled", () => { hide(); link.hidden = true; });

    if (isIOS && !dismissed) show();
  })();

  renderAll();
  renderIdle();
})();
