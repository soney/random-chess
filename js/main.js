// Piece Picker: ties the buttons, the saved state and the wheel together.
import { $ } from "./env.js";
import { TYPES, INFO, img, setPieceVars } from "./pieces.js";
import { state, save, pool, lastPick, addPick, newGame } from "./state.js";
import { sfx, say, buzz, wakeAudio, stopSounds, stopVoice } from "./audio.js";
import { randInt } from "./random.js";
import { confetti, prepareConfetti } from "./confetti.js";
import { stage, stageImg, setStage, setText } from "./stage.js";
import { hub, buildWheel, showResting, openWheel, turnTo, revealWinner, hurry } from "./wheel.js";
import { initScreen, holdFit, releaseFit } from "./screen.js";
import { initInstall } from "./install.js";

const spinBtn = $("#spinBtn"), grid = $("#grid"), historyEl = $("#history");
const soundBtn = $("#soundBtn"), voiceBtn = $("#voiceBtn");
const announceEl = $("#announce"), sides = $(".sides");
const sideTabs = [...sides.querySelectorAll(".side-tab")];

// ---------- rendering ----------
// tell screen readers (cleared first so repeats are read out too)
function announce(text) {
  announceEl.textContent = "";
  setTimeout(() => { announceEl.textContent = text; }, 60);
}

function renderSides() {
  for (const b of sideTabs) b.setAttribute("aria-pressed", String(b.dataset.side === state.side));
  sides.dataset.side = state.side;
}

// The six tiles are made once and then updated in place, so keyboard focus
// stays on a tile after it's toggled.
const cards = Object.fromEntries(TYPES.map((t) => {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "pc";
  card.dataset.type = t;
  setPieceVars(card, t);
  card.innerHTML = `
    <span class="mark" aria-hidden="true"></span>
    <img alt="">
    <span class="pc-name">${INFO[t].name}</span>`;
  grid.appendChild(card);
  return [t, card];
}));

function renderGrid() {
  for (const t of TYPES) {
    const card = cards[t], on = state.have[state.side][t];
    card.classList.toggle("off", !on);
    card.setAttribute("aria-pressed", String(on));
    card.setAttribute("aria-label", `${INFO[t].name}, ${on ? "still in the game" : "all gone"}`);
    card.querySelector(".mark").textContent = on ? "✓" : "✕";
    card.querySelector("img").src = img(state.side, t);
  }
}

function renderHistory() {
  historyEl.replaceChildren(...state.history[state.side].slice(0, 6).map((t) => {
    const i = new Image();
    i.src = img(state.side, t);
    i.alt = i.title = INFO[t].name;
    return i;
  }));
}

function renderSettings() {
  soundBtn.setAttribute("aria-pressed", String(state.sound));
  voiceBtn.setAttribute("aria-pressed", String(state.voice));
  soundBtn.firstElementChild.textContent = state.sound ? "🔊" : "🔇";
}

function renderIdle() {
  showResting();
  const last = lastPick();
  if (state.history[state.side].length === 1) setStage(last, { hint: "Your first move! Then tap SPIN." });
  else if (last) setStage(last, { hint: "Last pick. Tap SPIN for a new one!" });
  else setStage("N", { name: "Ready?", hint: "Tap SPIN to pick a piece!" });
}

function renderAll() { renderSides(); renderGrid(); renderHistory(); renderSettings(); buildWheel(); renderIdle(); }

// restart a one-shot CSS animation class
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// ---------- spin ----------
const REPEAT_WINDOW_MS = 30000;
const lastSpinAt = { w: 0, b: 0 };
let spinning = false;

// Every kind has the same chance, except that a quick second spin on the same
// side is less likely to land on the same piece again (1/4 the usual chance),
// e.g. when re-spinning because the last pick couldn't move.
function choosePiece(kinds) {
  const now = Date.now(), last = lastPick();
  const recent = now - lastSpinAt[state.side] < REPEAT_WINDOW_MS;
  lastSpinAt[state.side] = now;
  const weights = kinds.map((t) => (recent && t === last && kinds.length > 1 ? 1 : 4));
  let roll = randInt(weights.reduce((a, b) => a + b, 0)), i = 0;
  while (roll >= weights[i]) roll -= weights[i++];
  return kinds[i];
}

function celebrate(t) {
  announce(`${INFO[t].name}! ${INFO[t].hint}`);
  sfx.win();
  buzz([30, 40, 60]);
  confetti(t, hub);
  setTimeout(() => say(INFO[t].name), 350);
}

async function spin() {
  // a second tap while spinning = quick spin
  if (spinning) { if (hurry()) spinBtn.classList.add("rush"); return; }
  const kinds = pool();
  if (!kinds.length) {
    sfx.nope();
    stage.classList.remove("won");
    setText({ name: "Oops!", hint: "Turn on at least one piece below." });
    announce("No pieces are turned on. Turn on at least one piece first.");
    return;
  }
  spinning = true;
  holdFit();
  spinBtn.classList.remove("flow");
  spinBtn.classList.add("busy");
  announce("Spinning…");
  wakeAudio(); // unlock audio inside the tap (iOS)
  stopVoice();

  try {
    const final = choosePiece(kinds);
    prepareConfetti(final);
    buildWheel();
    stage.classList.add("spinning");
    setText({ hint: "Spinning… (tap again to hurry)" });
    const opening = openWheel();
    const { slot, rushed } = await turnTo(final, (t, progress) => {
      stageImg.src = img(state.side, t);
      setPieceVars(stage, t);
      setText({ name: INFO[t].name });
      sfx.tick(0.65 + progress * 0.85); // ticks rise in pitch
      buzz(5);
    });
    await opening;
    stage.classList.remove("spinning");
    await revealWinner(final, slot, rushed, () => celebrate(final));
    replay(cards[final], "picked");
    addPick(final);
    renderHistory();
  } finally {
    spinning = false;
    spinBtn.classList.remove("busy", "rush");
    // The rainbow flows for a few seconds (on load and after each pick),
    // then rests: no endless motion (WCAG 2.2.2).
    replay(spinBtn, "flow");
    releaseFit();
  }
}

// ---------- events ----------
spinBtn.addEventListener("click", spin);

grid.addEventListener("click", (e) => {
  const card = e.target.closest(".pc");
  if (!card || spinning) return;
  const t = card.dataset.type, have = state.have[state.side];
  have[t] = !have[t];
  sfx[have[t] ? "up" : "down"]();
  buzz(10);
  save();
  renderGrid();
  buildWheel();
  card.classList.remove("picked");
  replay(card, "bump");
});

for (const b of sideTabs) b.addEventListener("click", () => {
  if (spinning || state.side === b.dataset.side) return;
  state.side = b.dataset.side;
  sfx.click();
  save();
  renderAll();
});

soundBtn.addEventListener("click", () => {
  state.sound = !state.sound;
  save();
  renderSettings();
  if (state.sound) sfx.click(); else stopSounds();
});
voiceBtn.addEventListener("click", () => {
  state.voice = !state.voice;
  save();
  renderSettings();
  if (state.voice) say("hello"); else stopVoice();
});

$("#resetBtn").addEventListener("click", () => {
  if (spinning || !confirm("Start a new game? This puts all pieces back for both sides.")) return;
  newGame();
  sfx.up();
  renderAll();
  announce(`New game. First move: ${INFO[lastPick()].name}.`);
});

renderAll();
initScreen();
initInstall();
