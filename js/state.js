// Everything remembered between visits.
import { TYPES } from "./pieces.js";
import { randInt } from "./random.js";

const STORE_KEY = "piece-picker-v1";
const HISTORY_MAX = 10;
const OPENERS = ["N", "P"]; // the only pieces that can move first
const allIn = () => Object.fromEntries(TYPES.map((t) => [t, true]));

// Build a complete, valid state from whatever was saved (an older version,
// something damaged, or nothing), so the app can always start.
function restore(saved) {
  const s = saved && typeof saved === "object" ? saved : {};
  const have = (side) => Object.fromEntries(TYPES.map((t) => {
    if (s.have) return [t, s.have[side]?.[t] !== false];
    // older version stored piece counts: keep any kind with at least one left
    return [t, t === "K" || (s.counts?.[side]?.[t] ?? 1) > 0];
  }));
  const history = (side) => {
    const h = s.history?.[side];
    return Array.isArray(h) ? h.filter((t) => TYPES.includes(t)).slice(0, HISTORY_MAX) : [];
  };
  const opener = (side) => (OPENERS.includes(s.opener?.[side]) ? s.opener[side] : null);
  return {
    side: s.side === "b" ? "b" : "w",
    have: { w: have("w"), b: have("b") },
    sound: s.sound !== false,
    voice: s.voice !== false,
    history: { w: history("w"), b: history("b") },
    opener: { w: opener("w"), b: opener("b") },
  };
}

function load() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; }
}

export const state = restore(load());

// Each side starts the game with a random knight or pawn showing. It isn't a
// spin, so it's kept apart from the history of picks.
function pickOpeners() {
  for (const side of ["w", "b"]) {
    const kinds = OPENERS.filter((t) => state.have[side][t]);
    if (!kinds.includes(state.opener[side])) state.opener[side] = kinds.length ? kinds[randInt(kinds.length)] : null;
  }
  save();
}
export function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

// the kinds the current side still has
export const pool = () => TYPES.filter((t) => state.have[state.side][t]);
export const lastPick = () => state.history[state.side][0];
export const opener = () => state.opener[state.side];
export function addPick(t) {
  const h = state.history[state.side];
  h.unshift(t);
  h.length = Math.min(h.length, HISTORY_MAX);
  save();
}
export function newGame() {
  state.have = { w: allIn(), b: allIn() };
  state.history = { w: [], b: [] };
  state.opener = { w: null, b: null };
  pickOpeners();
}

pickOpeners(); // first ever visit
