// Zoey’s Sparkle Studio v4 — Studio Neural Multi-Voice Player, Web Audio Synthesizer, Runway Beat Engine & SFX
import { mediaURL } from "./media.js";

let AC = null;
let MUTED = false;
let beatInterval = null;
let beatStep = 0;
let currentTrack = "pop"; // "pop" | "fairy" | "rock" | "disco"
let voiceActive = false;
let voToken = 0;
let voSource = null;
let voFallbackEl = null;
let voCurrentPromise = Promise.resolve();
const voBufferCache = new Map();
const voRawCache = new Map();

export const DJ_TRACKS = [
  { id: "pop",   label: "💃 Pop Star" },
  { id: "fairy", label: "🦄 Fairy Sparkle" },
  { id: "rock",  label: "🎸 Rock Concert" },
  { id: "disco", label: "🪩 Disco Fever" }
];

export function setTrack(id) {
  currentTrack = id || "pop";
  if (beatInterval) startRunwayMusic();
}

export function getTrack() {
  return currentTrack;
}

function ac() {
  if (!AC) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) AC = new Ctx();
  }
  if (AC && AC.state === "suspended") {
    AC.resume().catch(() => {});
  }
  return AC;
}

export function setMuted(m) {
  MUTED = !!m;
  if (MUTED) {
    stopRunwayMusic();
    stopVoice();
  }
}

export function isMuted() {
  return MUTED;
}

export function unlockAudio() {
  ac();
  // Passively warm the welcome voice clip in RAM so the first tap speaks with zero lag
  prefetchVoice("welcome_title");
}

// Native iOS SwiftUI WKWebView haptic bridge (no-op in normal browser)
export function haptic(style = "light") {
  try {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.haptics) {
      window.webkit.messageHandlers.haptics.postMessage(style);
    } else if (navigator.vibrate) {
      navigator.vibrate(style === "heavy" ? 28 : (style === "medium" ? 16 : 8));
    }
  } catch (_) {}
}

export function ding(freq = 880, dur = 0.38) {
  if (MUTED) return;
  try {
    const c = ac();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 1.03, c.currentTime + dur * 0.5);
    g.gain.setValueAtTime(0.22, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
  } catch (_) {}
}

// Magical makeup-brush / sparkle-wand chime!
export function sparkleChime() {
  if (MUTED) return;
  haptic("light");
  const notes = [1046, 1318, 1568, 2093];
  notes.forEach((f, i) => {
    setTimeout(() => ding(f + Math.random() * 40, 0.24), i * 38);
  });
}

// Camera shutter click SFX for paparazzi & saving magazine covers!
export function cameraShutter() {
  if (MUTED) return;
  haptic("medium");
  try {
    const c = ac();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 0.09);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = i < len * 0.25 ? 1 : Math.pow(1 - (i - len * 0.25) / (len * 0.75), 3);
      d[i] = (Math.random() * 2 - 1) * env * 0.55;
    }
    const src = c.createBufferSource();
    const flt = c.createBiquadFilter();
    flt.type = "highpass";
    flt.frequency.value = 1800;
    src.buffer = buf;
    src.connect(flt);
    flt.connect(c.destination);
    src.start();
  } catch (_) {}
}

export function fanfare() {
  if (MUTED) return;
  haptic("heavy");
  const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  chord.forEach((f, i) => setTimeout(() => ding(f, 0.52), i * 115));
}

export function applause(dur = 1.6) {
  if (MUTED) return;
  try {
    const c = ac();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.sin(Math.min(1, t * 6) * Math.PI * 0.5) * Math.pow(1 - t, 1.4);
      const clapMod = 0.65 + 0.35 * Math.sin(i * 0.015) * Math.sin(i * 0.0073);
      d[i] = (Math.random() * 2 - 1) * env * clapMod;
    }
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = buf;
    f.type = "bandpass";
    f.frequency.value = 1150;
    f.Q.value = 0.55;
    g.gain.value = 0.42;
    s.connect(f);
    f.connect(g);
    g.connect(c.destination);
    s.start();
  } catch (_) {}
}

// Rising musical xylophone chime for popping floating runway stars!
export function popNote(combo = 0) {
  if (MUTED) return;
  haptic("light");
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
  const f = scale[combo % scale.length];
  ding(f, 0.28);
}

// Cute playful pet chirp/boop sound!
export function petChirp() {
  if (MUTED) return;
  haptic("light");
  try {
    const c = ac();
    if (!c) return;
    const now = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(620, now);
    o.frequency.exponentialRampToValueAtTime(1180, now + 0.11);
    o.frequency.exponentialRampToValueAtTime(840, now + 0.22);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + 0.25);
  } catch (_) {}
}

// Crisp wooden peg tick for the Prize Wheel!
export function wheelTick() {
  if (MUTED) return;
  haptic("light");
  try {
    const c = ac();
    if (!c) return;
    const now = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(980, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + 0.055);
  } catch (_) {}
}

const TICK_MS = { pop: 235, fairy: 215, rock: 195, disco: 210 };
const tickMs = () => TICK_MS[currentTrack] || TICK_MS.pop;
export function stepSeconds() { return 2 * tickMs() / 1000; }

// Upbeat 4-Track Runway DJ Groove Loop!
export function startRunwayMusic() {
  stopRunwayMusic();
  if (MUTED) return;
  beatStep = 0;

  const tracks = {
    pop: {
      wave: "triangle",
      bass: [130.81, 130.81, 164.81, 196.0, 174.61, 174.61, 196.0, 220.0],
      lead: [523.25, 659.25, 783.99, 659.25, 698.46, 880.0, 783.99, 1046.5]
    },
    fairy: {
      wave: "sine",
      bass: [196.0, 246.94, 293.66, 246.94, 261.63, 329.63, 392.0, 329.63],
      lead: [1046.5, 1318.5, 1568.0, 2093.0, 1568.0, 1318.5, 1174.66, 1568.0]
    },
    rock: {
      wave: "sawtooth",
      bass: [110.0, 110.0, 130.81, 146.83, 110.0, 110.0, 164.81, 146.83],
      lead: [440.0, 523.25, 659.25, 587.33, 440.0, 659.25, 783.99, 880.0]
    },
    disco: {
      wave: "triangle",
      bass: [146.83, 293.66, 146.83, 293.66, 174.61, 349.23, 196.0, 392.0],
      lead: [587.33, 880.0, 783.99, 659.25, 587.33, 783.99, 880.0, 1174.66]
    }
  };
  const tr = tracks[currentTrack] || tracks.pop;

  const tick = () => {
    if (MUTED) return;
    try {
      const c = ac();
      if (!c) return;
      const now = c.currentTime;
      // Gently duck DJ beat whenever the Host or Judges are speaking so voiceovers cut through crystal-clear!
      const duck = voiceActive ? 0.34 : 1.0;
      // Kick drum
      if (beatStep % 2 === 0 && currentTrack !== "fairy") {
        const ko = c.createOscillator(), kg = c.createGain();
        ko.type = "sine";
        ko.frequency.setValueAtTime(currentTrack === "rock" ? 165 : 140, now);
        ko.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        kg.gain.setValueAtTime(0.34 * duck, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        ko.connect(kg); kg.connect(c.destination);
        ko.start(now); ko.stop(now + 0.17);
      }
      // Crisp hi-hat
      if (beatStep % 2 === 1 && currentTrack !== "fairy") {
        const len = Math.floor(c.sampleRate * 0.04);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        f.type = "highpass"; f.frequency.value = 6000; g.gain.value = 0.1 * duck;
        s.buffer = buf; s.connect(f); f.connect(g); g.connect(c.destination);
        s.start(now);
      }
      // Bassline
      const bo = c.createOscillator(), bg = c.createGain();
      bo.type = tr.wave;
      bo.frequency.setValueAtTime(tr.bass[beatStep % tr.bass.length], now);
      bg.gain.setValueAtTime((currentTrack === "rock" ? 0.08 : 0.13) * duck, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      bo.connect(bg); bg.connect(c.destination);
      bo.start(now); bo.stop(now + 0.21);

      // Lead melody / fairy sparkle arpeggio
      if (currentTrack === "fairy" || beatStep % 2 === 0) {
        const so = c.createOscillator(), sg = c.createGain();
        so.type = "sine";
        const idx = currentTrack === "fairy" ? beatStep : Math.floor(beatStep / 2);
        so.frequency.setValueAtTime(tr.lead[idx % tr.lead.length], now);
        sg.gain.setValueAtTime((currentTrack === "fairy" ? 0.11 : 0.08) * duck, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        so.connect(sg); sg.connect(c.destination);
        so.start(now); so.stop(now + 0.29);
      }
    } catch (_) {}
    beatStep++;
  };
  tick();
  beatInterval = setInterval(tick, tickMs());
}

export function stopRunwayMusic() {
  if (beatInterval) {
    clearInterval(beatInterval);
    beatInterval = null;
  }
}

// ---------- Studio Neural Multi-Voice Player (Zero Robotic Browser TTS!) ----------
function clipURL(key) {
  return mediaURL("audio/vo/" + key + ".mp3" + (key === "welcome_title" ? "?v=9" : ""));
}

export function prefetchVoice(key) {
  if (!key || voBufferCache.has(key) || voRawCache.has(key)) return;
  const p = fetch(clipURL(key))
    .then(r => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  voRawCache.set(key, p);
}

async function loadVoiceBuffer(key) {
  if (voBufferCache.has(key)) return voBufferCache.get(key);
  const c = ac();
  if (!c) return null;
  try {
    let rawPromise = voRawCache.get(key);
    if (!rawPromise) {
      rawPromise = fetch(clipURL(key))
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
      voRawCache.set(key, rawPromise);
    }
    const raw = await rawPromise;
    if (!raw) return null;
    const decoded = await c.decodeAudioData(raw.slice(0));
    voBufferCache.set(key, decoded);
    return decoded;
  } catch (_) {
    return null;
  }
}

export function stopVoice() {
  voToken++;
  voiceActive = false;
  if (voSource) {
    try { voSource.onended = null; voSource.stop(); } catch (_) {}
    voSource = null;
  }
  if (voFallbackEl) {
    try { voFallbackEl.pause(); voFallbackEl.currentTime = 0; } catch (_) {}
  }
}

async function playSingleClip(key, token) {
  if (MUTED || !key || token !== voToken) return;
  const c = ac();
  const buf = await loadVoiceBuffer(key);
  if (MUTED || token !== voToken) return;

  if (c && buf) {
    if (c.state === "suspended") {
      await c.resume().catch(() => {});
    }
    if (MUTED || token !== voToken) return;
    await new Promise(resolve => {
      try {
        const src = c.createBufferSource();
        const g = c.createGain();
        src.buffer = buf;
        g.gain.value = 1.05;
        src.connect(g);
        g.connect(c.destination);
        voSource = src;
        voiceActive = true;
        src.onended = () => {
          if (voSource === src) voSource = null;
          resolve();
        };
        src.start(0);
      } catch (_) {
        resolve();
      }
    });
    return;
  }

  // HTMLAudioElement fallback if Web Audio decode isn't available
  await new Promise(resolve => {
    try {
      if (!voFallbackEl) {
        voFallbackEl = new Audio();
        voFallbackEl.playsInline = true;
      }
      voFallbackEl.src = clipURL(key);
      voiceActive = true;
      const done = () => {
        voFallbackEl.onended = null;
        voFallbackEl.onerror = null;
        resolve();
      };
      voFallbackEl.onended = done;
      voFallbackEl.onerror = done;
      const p = voFallbackEl.play();
      if (p && p.catch) p.catch(done);
    } catch (_) {
      resolve();
    }
  });
}

export function playVoiceSeq(keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  stopVoice();
  if (MUTED || !list.length) {
    voCurrentPromise = Promise.resolve();
    return voCurrentPromise;
  }
  const token = voToken;
  list.forEach(prefetchVoice);
  voCurrentPromise = (async () => {
    for (let i = 0; i < list.length; i++) {
      if (MUTED || token !== voToken) break;
      await playSingleClip(list[i], token);
      if (i < list.length - 1 && !MUTED && token === voToken) {
        await new Promise(r => setTimeout(r, 110));
      }
    }
    if (token === voToken) voiceActive = false;
  })();
  return voCurrentPromise;
}

export function playVoice(key) {
  return playVoiceSeq([key]);
}

// Waits at least minMs, or until the active voice clip finishes (capped at maxMs) + natural breath
export async function waitVoice(minMs = 1500, maxMs = 6800) {
  const t0 = performance.now();
  if (!MUTED && voiceActive) {
    await Promise.race([
      voCurrentPromise,
      new Promise(r => setTimeout(r, maxMs))
    ]);
    const elapsed = performance.now() - t0;
    const rem = Math.max(180, minMs - elapsed);
    await new Promise(r => setTimeout(r, rem));
  } else {
    await new Promise(r => setTimeout(r, minMs));
  }
}

export function say(text, clipKey = null) {
  if (MUTED) return;
  if (clipKey) {
    playVoice(clipKey);
  }
}
