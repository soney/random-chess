(() => {
  "use strict";

  // ---------- piece data ----------
  const TYPES = ["K", "Q", "R", "B", "N", "P"];
  const INFO = {
    K: { name: "King",   color: "#e5483d", deep: "#b93a31", light: "#eb7068", hint: "One step any way. Keep him safe!" },
    Q: { name: "Queen",  color: "#f07a1a", deep: "#a65412", light: "#f07a1a", hint: "Zooms any direction, as far as she likes!" },
    R: { name: "Rook",   color: "#e0a100", deep: "#8d6500", light: "#e0a100", hint: "Rolls straight: up, down, or side to side." },
    B: { name: "Bishop", color: "#1fa36a", deep: "#17794e", light: "#35ac79", hint: "Slides along the diagonals." },
    N: { name: "Knight", color: "#2f7de1", deep: "#2769bd", light: "#5d9ae8", hint: "Hops in an L, and can jump over pieces!" },
    P: { name: "Pawn",   color: "#8b4fe0", deep: "#8049ce", light: "#ad82e9", hint: "Marches forward (two steps on its first move)." },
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
      // draw each colored piece once into a small bitmap; confetti then just
      // copies bitmaps each frame instead of re-drawing vector art
      const px = Math.round(48 * Math.min(2, window.devicePixelRatio || 1));
      CONFETTI_COLORS.forEach((c) => {
        const i = new Image();
        i.onload = () => {
          const cvs = document.createElement("canvas");
          cvs.width = cvs.height = px;
          cvs.getContext("2d").drawImage(i, 0, 0, px, px);
          TINTED[t].push(cvs);
        };
        i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replaceAll('fill="#fff"', `fill="${c}"`));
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
    // rising sparkle as the wheel opens up
    unfurl() { [523, 659, 784, 988, 1175].forEach((f, i) => tone(f, i * 0.045, 0.12, { type: "sine", vol: 0.07 })); },
    // the winning piece flying to the middle
    whoosh(dur = 0.5) {
      const a = audio(); if (!a) return;
      const t0 = a.currentTime, n = Math.floor(a.sampleRate * dur);
      const buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(); src.buffer = buf;
      const f = a.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.4;
      f.frequency.setValueAtTime(350, t0); f.frequency.exponentialRampToValueAtTime(2800, t0 + dur);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f).connect(g).connect(a.destination);
      src.start(t0); src.stop(t0 + dur + 0.02);
      tone(300, 0, dur, { type: "sine", vol: 0.06, slide: 3 });
    },
    // little "boing" when a piece pops
    boing() { tone(880, 0, 0.09, { type: "sine", vol: 0.1, slide: 1.5 }); },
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
    const d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = innerWidth * d; cv.height = innerHeight * d;
    cx.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", sizeCanvas); sizeCanvas();
  function confetti(type) {
    const r = stage.querySelector(".hub").getBoundingClientRect();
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
      if (p.img.complete === false) continue;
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
    return TYPES.filter((t) => h[t]);
  }

  // ---------- rendering ----------
  // piece color plus its accessible text shades (deep: light mode, light: dark mode)
  function setPieceVars(el, t) {
    el.style.setProperty("--piece-color", INFO[t].color);
    el.style.setProperty("--piece-deep", INFO[t].deep);
    el.style.setProperty("--piece-light", INFO[t].light);
  }
  const announceEl = $("#announce");
  function announce(text) { announceEl.textContent = ""; setTimeout(() => { announceEl.textContent = text; }, 60); }

  function setStage(t, { name, hint } = {}) {
    stageImg.src = img(state.side, t);
    stageImg.alt = INFO[t].name;
    setPieceVars(stage, t);
    stageName.textContent = name ?? INFO[t].name;
    stageHint.textContent = hint ?? INFO[t].hint;
  }

  function renderSides() {
    document.querySelectorAll(".side-tab").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.side === state.side)));
    document.querySelector(".sides").dataset.side = state.side;
  }

  function renderGrid() {
    const h = state.have[state.side];
    grid.innerHTML = "";
    for (const t of TYPES) {
      const on = !!h[t];
      const card = document.createElement("button");
      card.type = "button";
      card.className = "pc" + (on ? "" : " off");
      card.dataset.type = t;
      card.setAttribute("aria-pressed", String(on));
      card.setAttribute("aria-label", `${INFO[t].name}, ${on ? "still in the game" : "all gone"}`);
      card.style.setProperty("--c", INFO[t].color);
      card.style.setProperty("--cd", INFO[t].deep);
      card.style.setProperty("--cl", INFO[t].light);
      card.innerHTML = `
        <span class="mark" aria-hidden="true">${on ? "✓" : "✕"}</span>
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
    stage.classList.remove("won", "spinning", "rays");
    showResting();
    const last = state.history[state.side][0];
    if (last) setStage(last, { hint: "Last pick. Tap SPIN for a new one!" });
    else setStage("N", { name: "Ready?", hint: "Tap SPIN to pick a piece!" });
  }

  function renderAll() { renderSides(); renderGrid(); renderHistory(); renderSettings(); buildWheel(); }

  // ---------- wheel ----------
  // Flow: resting = big result piece in the middle, no wheel.
  // SPIN: the big piece shrinks into the hub while the wheel's slices fan out
  // and start turning. Landing: the winning piece pops, flies off the wheel
  // into the middle and grows into the new big result, while the other
  // slices burst outward and fade away.
  const wheel = $("#wheel"), pointer = $("#pointer"), hub = $("#hub");
  const wrap = stage.querySelector(".wheel-wrap");
  // The middle circle is laid out at its big "result" size and shrunk down
  // for the wheel, so it is always drawn sharp and matches the flying piece.
  const HERO_PCT = 66.6;            // result circle: % of the wheel's width
  const HUB_SMALL = 36 / HERO_PCT;  // scale while the wheel is showing
  const TOKEN_DIST = 64;      // distance of the piece circles from the centre (svg units)
  let segs = [], segEls = [], rimEl = null;
  let segAngle = 360, wheelAngle = 0, tokenR = 22;
  let wheelShown = false;


  // Each slice is its own layer (a div holding a small svg wedge plus the
  // piece), so opening/bursting only moves layers: smooth on phones.
  let openAnims = [];
  function buildWheel() {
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
        <div class="token" style="left:${cx - size}%;top:${cy - size}%;width:${size * 2}%;height:${size * 2}%;transform:rotate(${mid}deg)" data-rot="${mid}"><img src="${img(state.side, t)}" alt=""></div>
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
    if (pointer.animate) pointer.animate(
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
  function showResting() {
    wheelShown = false;
    hideWheel();
    stage.classList.add("result");
    stage.classList.remove("spinning", "revealing");
    setHub(1, 1);
  }

  // big piece shrinks into the hub; slices fan out from the middle
  async function openWheel() {
    wheelShown = true;
    stage.classList.remove("result", "won", "rays", "revealing");
    for (const el of [...segEls, rimEl]) { el.getAnimations().forEach((a) => a.cancel()); el.style.opacity = ""; el.style.transform = ""; }
    segEls.forEach((el) => { const tok = el.querySelector(".token"); tok.style.opacity = ""; });
    if (reducedMotion) { setHub(HUB_SMALL, 1); return; }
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
    if (rushNow) openAnims.forEach((a) => a.finish());
    await Promise.all(openAnims.map((a) => a.finished.catch(() => {})));
    openAnims = [];
  }

  // One continuous move: the winner pops up and swoops into the middle,
  // growing; the other slices burst away; the rays grow out as it arrives;
  // onImpact() (confetti, fanfare, name) fires as it hits the middle, while
  // it is still overshooting and settling.
  async function revealWinner(final, slot, rushed, onImpact) {
    const k = rushed ? 0.55 : 1;
    const g = segEls[slot], token = g.querySelector(".token");
    setPieceVars(stage, final);
    stage.style.setProperty("--burst-color", INFO[final].color);
    if (reducedMotion) { setStage(final); showResting(); stage.classList.add("rays"); onImpact(); return; }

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
    stage.classList.add("result", "revealing"); // pointer, rim ring and text ease away
    setHub(HUB_SMALL * 0.6, 0, 220 * k);
    sfx.boing();
    setTimeout(() => sfx.whoosh((dur * (IMPACT - 0.14)) / 1000), dur * 0.12);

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
    setTimeout(() => {
      setStage(final);
      stage.classList.remove("revealing");
      stage.classList.add("won");
      onImpact();
    }, dur * IMPACT);

    try { await flight.finished; } catch (_) {}
    await Promise.all(burst.map((a) => a.finished.catch(() => {})));
    segEls.forEach((el) => { el.style.transformOrigin = ""; });

    // hand over from the flying copy to the big circle (they look identical)
    wheelShown = false;
    hideWheel();
    setHub(1, 1);
    fly.remove();
  }

  // ---------- spin ----------
  const REPEAT_WINDOW_MS = 30000;
  const lastSpinAt = { w: 0, b: 0 };
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let spinning = false;
  let anim = null;      // { from, to, start, dur } for the running spin
  let rushNow = false;  // quick spin requested: skip the wheel's opening too
  let afterSpin = () => {}; // set by the screen-fitting code below
  const easeOutSpin = (t) => 1 - Math.pow(1 - t, 2.8);

  function hurry() {
    // second tap while spinning = quick spin: finish the same spin fast
    if (!anim || anim.rushed) return;
    anim.rushed = true;
    rushNow = true;
    openAnims.forEach((a) => a.finish());
    spinBtn.classList.add("rush");
    anim.from = wheelAngle;
    anim.to = wheelAngle + Math.min(anim.to - wheelAngle, 360 + (((anim.to - wheelAngle) % 360) + 360) % 360);
    anim.start = performance.now();
    anim.dur = 320;
  }

  async function spin() {
    if (spinning) { hurry(); return; }
    const p = pool();
    if (!p.length) {
      sfx.nope();
      stage.classList.remove("won");
      stageName.textContent = "Oops!";
      stageHint.textContent = "Turn on at least one piece below.";
      announce("No pieces are turned on. Turn on at least one piece first.");
      return;
    }
    spinning = true;
    rushNow = false;
    spinBtn.classList.remove("flow");
    spinBtn.classList.add("busy");
    announce("Spinning…");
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

    setWheel(((wheelAngle % 360) + 360) % 360);
    buildWheel();
    // pick one of the slices showing that piece, and a spot inside it
    const slots = segs.map((t, i) => (t === final ? i : -1)).filter((i) => i >= 0);
    const slot = slots[randInt(slots.length)];
    const local = slot * segAngle + segAngle * (0.2 + 0.6 * (randInt(1000) / 1000));
    const turns = reducedMotion ? 1 : 3;
    const base = wheelAngle + 360 * turns;
    const to = base + ((((-local - base) % 360) + 360) % 360);

    stage.classList.add("spinning");
    stageHint.textContent = "Spinning… (tap again to hurry)";
    const opening = openWheel();

    let seg = segAt(wheelAngle);
    anim = { from: wheelAngle, to, start: performance.now(), dur: reducedMotion ? 800 : 1900 + randInt(400), rushed: false };
    await new Promise((resolve) => {
      const frame = (ts) => {
        const t = Math.min(1, Math.max(0, (ts - anim.start) / anim.dur));
        setWheel(anim.from + (anim.to - anim.from) * easeOutSpin(t));
        const cur = segAt(wheelAngle);
        if (cur !== seg) {
          seg = cur;
          const tt = segs[seg];
          stageImg.src = img(state.side, tt);
          setPieceVars(stage, tt);
          stageName.textContent = INFO[tt].name;
          sfx.tick(anim.rushed ? 1 : t);
          flickPointer();
          buzz(5);
        }
        if (t < 1) requestAnimationFrame(frame); else resolve();
      };
      requestAnimationFrame(frame);
    });
    const rushed = anim.rushed;
    anim = null;
    await opening;
    stage.classList.remove("spinning");

    await revealWinner(final, slot, rushed, () => {
      announce(`${INFO[final].name}! ${INFO[final].hint}`);
      sfx.win();
      buzz([30, 40, 60]);
      confetti(final);
      setTimeout(() => say(INFO[final].name + "!"), 350);
    });

    const card = grid.querySelector(`.pc[data-type="${final}"]`);
    if (card) { card.classList.remove("picked"); void card.offsetWidth; card.classList.add("picked"); }

    state.history[state.side].unshift(final);
    state.history[state.side].length = Math.min(state.history[state.side].length, 10);
    save();
    renderHistory();

    spinning = false;
    spinBtn.classList.remove("busy", "rush");
    flowRainbow();
    afterSpin();
  }

  // The rainbow on SPIN flows for a few seconds (on load and after each
  // pick), then rests: no endless motion (WCAG 2.2.2).
  function flowRainbow() {
    spinBtn.classList.remove("flow");
    void spinBtn.offsetWidth;
    spinBtn.classList.add("flow");
  }

  // ---------- events ----------
  spinBtn.addEventListener("click", spin);

  grid.addEventListener("click", (e) => {
    const card0 = e.target.closest(".pc");
    if (!card0 || spinning) return;
    const t = card0.dataset.type;
    const h = state.have[state.side];
    h[t] = !h[t];
    h[t] ? sfx.up() : sfx.down();
    buzz(10);
    save();
    renderGrid();
    buildWheel();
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
        steps.innerHTML = /iPhone|iPod/.test(navigator.userAgent)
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

  // bottom of the last real content on the page (its bottom padding is just air)
  function contentBottom() {
    let bottom = 0;
    for (const el of document.querySelectorAll(".app > *, .play > *, .panel > *")) {
      if (el.matches(".play, .panel") && getComputedStyle(el).display === "contents") continue;
      const r = el.getBoundingClientRect();
      if (r.height) bottom = Math.max(bottom, r.bottom + scrollY);
    }
    return bottom;
  }

  // ---------- fit the screen: SPIN always visible without scrolling ----------
  // Safari's toolbars cover part of the screen (on newer iPhones the bottom
  // bar floats over the page), so measure what's really visible and size the
  // wheel to leave SPIN in view with room to spare. Only refit when the width
  // changes or the visible area shrinks, so the wheel doesn't jump around
  // while Safari's bars collapse and expand during scrolling.
  (() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    // room kept free below SPIN: the floating Safari toolbar / home indicator
    const reserve = () => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);visibility:hidden";
      document.body.appendChild(probe);
      const safe = probe.getBoundingClientRect().height;
      probe.remove();
      // iPhone Safari's bottom bar floats over the page; iPad Safari's
      // toolbar is at the top, so it only needs a little breathing room
      const isIPad = /iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const landscape = innerWidth > innerHeight;
      return safe + (isIOS && !standalone && !isIPad && !landscape ? 64 : 18);
    };
    let lastW = 0, lastH = Infinity, pending = false;
    function fit(force) {
      if (spinning) { pending = true; return; }
      const vw = document.documentElement.clientWidth;
      const vh = Math.min(window.visualViewport ? window.visualViewport.height : innerHeight, innerHeight);
      if (!force && vw === lastW && vh >= lastH) return;
      lastW = vw; lastH = vh;
      // phones: up to 300px; tablets/desktop: as big as the column allows
      const stageInner = stage.clientWidth - 32;
      const twoCol = getComputedStyle(document.querySelector(".app")).display === "grid";
      const maxW = !twoCol && vw < 600 ? Math.min(vw * 0.76, 300) : Math.min(stageInner * 0.86, 520);
      const minW = 130;
      const cur = wrap.getBoundingClientRect().width;
      // keep both the wheel area and SPIN on screen (SPIN is below the wheel
      // on phones in portrait; beside it in landscape)
      const spinBottom = spinBtn.getBoundingClientRect().bottom + scrollY + 8; // + 3D edge
      const stageBottom = stage.getBoundingClientRect().bottom + scrollY;
      const over = Math.max(spinBottom, stageBottom) + reserve() - vh;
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
    const refit = () => requestAnimationFrame(() => fit(false));
    addEventListener("resize", refit);
    window.visualViewport && visualViewport.addEventListener("resize", refit);
    addEventListener("orientationchange", () => setTimeout(() => fit(true), 300));
    afterSpin = () => { if (pending) { pending = false; fit(true); } };
    // fit now, and again once the rounded font has loaded (it changes heights)
    requestAnimationFrame(() => fit(true));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit(true));
  })();

  // ---------- no scrolling when everything already fits ----------
  // If the whole app is on screen, lock the page so it can't be dragged or
  // rubber-banded (especially as a Home Screen app). Rechecked whenever the
  // layout or the screen changes; if content ever doesn't fit, it scrolls.
  (() => {
    const root = document.documentElement, app = document.querySelector(".app");
    let locked = false;
    function check() {
      const vh = Math.min(window.visualViewport ? visualViewport.height : innerHeight, innerHeight);
      const fits = contentBottom() <= vh + 1;
      if (fits !== locked) {
        locked = fits;
        root.classList.toggle("fits", fits);
        if (fits) scrollTo(0, 0);
      }
    }
    const recheck = () => requestAnimationFrame(check);
    new ResizeObserver(recheck).observe(app);
    addEventListener("resize", recheck);
    window.visualViewport && visualViewport.addEventListener("resize", recheck);
    // older iOS ignores overflow:hidden for touch drags: block them while locked
    document.addEventListener("touchmove", (e) => { if (locked && e.cancelable) e.preventDefault(); }, { passive: false });
    recheck();
  })();

  renderAll();
  renderIdle();
})();
