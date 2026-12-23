// Plays the pre-recorded clips in sounds/ (made by tools/make-sounds.py).
//
// Kind to the browser: clips are decoded once up front, the audio device is
// only opened on the first tap that makes a sound, and it is released again
// shortly after the last clip ends.
import { state } from "./state.js";
import { INFO } from "./pieces.js";

const EFFECTS = ["tick", "win", "unfurl", "whoosh", "pop", "up", "down", "nope", "click"];
const WORDS = ["hello", ...Object.values(INFO).map((p) => p.name.toLowerCase())];
const IDLE_MS = 1500;   // release the audio device after this much quiet
const LATE_MS = 400;    // a sound that couldn't start by now is skipped, not played late

const AudioCtx = window.AudioContext || window.webkitAudioContext;
const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;

const clips = {};       // name -> decoded AudioBuffer
let ctx = null, idleTimer = 0;
const playing = new Map(); // source -> "effect" | "voice"

// Decoding needs a context but not the audio device, so use an offline one.
if (AudioCtx && OfflineCtx) {
  const decoder = new OfflineCtx(1, 1, 44100);
  const load = async (name, ext) => {
    try {
      const res = await fetch(`sounds/${name}.${ext}`);
      if (!res.ok) return;
      const data = await res.arrayBuffer();
      clips[name] = await new Promise((ok, fail) => decoder.decodeAudioData(data, ok, fail)?.catch(fail));
    } catch { /* that clip just stays silent */ }
  };
  for (const n of EFFECTS) load(n, "wav");
  for (const n of WORDS) load(n, "mp3");
}

function releaseWhenIdle() {
  clearTimeout(idleTimer);
  if (playing.size) return;
  idleTimer = setTimeout(async () => {
    try { await ctx.suspend(); } catch { return; }
    if (playing.size) ctx.resume().catch(() => {}); // something started meanwhile
  }, IDLE_MS);
}

// Open (or reopen) the audio device. Call inside a tap: iOS insists.
export function wakeAudio() {
  if (!AudioCtx || !(state.sound || state.voice)) return null;
  if (!ctx) {
    // on iOS, mix with music that is already playing instead of stopping it
    try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* optional */ }
    try { ctx = new AudioCtx(); } catch { return null; }
  }
  const ready = ctx.state === "running" ? null : ctx.resume();
  ready?.catch(() => {});
  releaseWhenIdle();
  return { ready };
}

function play(name, kind, rate = 1) {
  const awake = wakeAudio();
  if (!awake || !clips[name]) return;
  const start = () => {
    const src = ctx.createBufferSource();
    src.buffer = clips[name];
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    src.onended = () => { src.disconnect(); playing.delete(src); releaseWhenIdle(); };
    playing.set(src, kind);
    clearTimeout(idleTimer);
    src.start();
  };
  if (!awake.ready) { start(); return; }
  const asked = performance.now();
  const wanted = () => (kind === "voice" ? state.voice : state.sound);
  awake.ready.then(() => { if (wanted() && performance.now() - asked < LATE_MS) start(); }, () => {});
}

function stop(kind) {
  for (const [src, k] of playing) if (k === kind) src.stop();
}

export const stopSounds = () => stop("effect");
export const stopVoice = () => stop("voice");

const effect = (name) => (rate) => { if (state.sound) play(name, "effect", rate); };
export const sfx = Object.fromEntries(EFFECTS.map((n) => [n, effect(n)]));

// word: a piece name or "hello"
export function say(word) {
  if (!state.voice) return;
  stopVoice();
  play(word.toLowerCase(), "voice");
}

export const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* optional */ } };
