// The big piece in the middle, with its name and hint underneath.
import { $ } from "./env.js";
import { INFO, img, setPieceVars } from "./pieces.js";
import { state } from "./state.js";

export const stage = $("#stage"), stageImg = $("#stageImg");
const nameEl = $("#stageName"), hintEl = $("#stageHint");

export function setStage(t, { name = INFO[t].name, hint = INFO[t].hint } = {}) {
  stageImg.src = img(state.side, t);
  stageImg.alt = INFO[t].name;
  setPieceVars(stage, t);
  setText({ name, hint });
}

export function setText({ name, hint }) {
  if (name !== undefined) nameEl.textContent = name;
  if (hint !== undefined) hintEl.textContent = hint;
}
