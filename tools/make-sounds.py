#!/usr/bin/env python3
"""Regenerate the clips in sounds/. Only needed to change how the app sounds.

    pip install numpy kokoro-onnx          (ffmpeg must also be installed)
    python3 tools/make-sounds.py MODEL_DIR

MODEL_DIR holds kokoro-v1.0.onnx and voices-v1.0.bin from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
Leave MODEL_DIR out to regenerate only the sound effects.

Effects are WAV because MP3 adds a short silence at the start, which would make
the wheel's ticks late. Voice clips are MP3 to keep them small.
"""
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parent.parent / "sounds"
RATE = 22050
rng = np.random.default_rng(1)  # fixed seed: same files every time


def note(freq, dur, vol, slide=1.0, partials=((1, 1.0), (2, 0.22), (4, 0.07)), attack=0.004):
    """A soft mallet note: quick rounded attack, natural decay, few overtones."""
    n = int(RATE * dur)
    t = np.arange(n) / RATE
    phase = 2 * np.pi * np.cumsum(freq * slide ** (t / dur)) / RATE
    out = sum(a * np.exp(-4.5 * k ** 0.5 * t / dur) * np.sin(k * phase) for k, a in partials)
    a = max(1, int(RATE * attack))
    out[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    f = max(1, n // 5)
    out[-f:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(f) / f)
    return vol * out


def mix(*parts):
    """mix((start_seconds, samples), ...)"""
    out = np.zeros(max(int(s * RATE) + len(x) for s, x in parts))
    for s, x in parts:
        i = int(s * RATE)
        out[i:i + len(x)] += x
    return out


def whoosh(dur):
    """Air rushing past: noise through a band-pass filter that sweeps upward."""
    n = int(RATE * dur)
    p = np.arange(n) / n
    f = 2 * np.sin(np.pi * 300 * 7 ** p / RATE)
    noise, out, low, band = rng.uniform(-1, 1, n), np.zeros(n), 0.0, 0.0
    for i in range(n):
        low += f[i] * band
        band += f[i] * (noise[i] - low - 0.9 * band)
        out[i] = band
    env = np.where(p < 0.6, np.sin(p / 0.6 * np.pi / 2) ** 2, np.cos((p - 0.6) / 0.4 * np.pi / 2) ** 2)
    out *= env
    return 0.22 * out / np.abs(out).max()


EFFECTS = {
    # pitched in the middle of its range; the app plays it slower or faster
    "tick": lambda: note(800, 0.07, 0.16, partials=((1, 1.0), (2.7, 0.3)), attack=0.001),
    "win": lambda: mix(
        *[(i * 0.09, note(f, 0.5, 0.17)) for i, f in enumerate((523.25, 659.25, 783.99))],
        *[(0.27, note(f, 1.0, v)) for f, v in ((1046.5, 0.17), (1318.5, 0.09), (783.99, 0.08))]),
    "unfurl": lambda: mix(*[(i * 0.045, note(f, 0.25, 0.09)) for i, f in enumerate((523, 659, 784, 988, 1175))]),
    "whoosh": lambda: whoosh(0.6),
    "pop": lambda: note(660, 0.13, 0.15, slide=1.5),
    "up": lambda: note(440, 0.18, 0.17, slide=1.5),
    "down": lambda: note(520, 0.22, 0.17, slide=0.6),
    "nope": lambda: mix((0, note(247, 0.2, 0.2)), (0.14, note(196, 0.3, 0.2))),
    "click": lambda: note(900, 0.05, 0.12, attack=0.001),
}

# phonemes in the voice model's own notation
VOICE = {
    "king": "kˈɪŋ!", "queen": "kwˈin!", "rook": "ɹˈʊk!", "bishop": "bˈɪʃəp!",
    "knight": "nˈIt!", "pawn": "pˈɔn!", "hello": "həlˈO!",
}


def make_effects():
    for name, make in EFFECTS.items():
        pcm = (np.clip(make(), -1, 1) * 32767).astype("<i2")
        with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(pcm.tobytes())


def make_voice(models):
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
    for name, phonemes in VOICE.items():
        x, rate = kokoro.create(phonemes, voice="af_heart", speed=0.9, is_phonemes=True)
        x = np.asarray(x).squeeze()
        # trim the silence, keeping the soft start and end of the word
        loud = np.flatnonzero(np.abs(x) > 0.004)
        x = x[max(0, loud[0] - rate // 50):loud[-1] + rate // 12].copy()
        fade = rate // 100
        x[:fade] *= np.linspace(0, 1, fade)
        x[-fade:] *= np.linspace(1, 0, fade)
        # same loudness for every word; no compression or pitch changes
        speech = x[np.abs(x) > 0.02]
        x *= min(0.16 / np.sqrt(np.mean(speech ** 2)), 0.85 / np.abs(x).max())
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
             "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "96k", str(OUT / f"{name}.mp3")],
            input=x.astype("<f4").tobytes(), check=True)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    make_effects()
    if len(sys.argv) > 1:
        make_voice(Path(sys.argv[1]))
