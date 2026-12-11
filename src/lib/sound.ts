/**
 * Casino table sounds, synthesised with the Web Audio API (no audio files to download).
 *
 *  shuffle → a riffle: a fast run of paper clicks that speeds up, then settles
 *  deal    → a card sliding across felt, then a soft tap as it lands
 *  flip    → the crisp snap of a card turning over
 *  open    → clay poker chips clacking onto a stack
 *  close   → a single soft chip
 *  click   → a light chip tick for buttons
 *
 * Everything runs through a short "room" reverb so it sounds like a table,
 * not a speaker. Browsers only allow sound after the visitor has clicked,
 * tapped or pressed a key, so the first deal on page load is silent.
 * The on/off choice is remembered per browser.
 */
export type Sfx = 'shuffle' | 'deal' | 'flip' | 'open' | 'close' | 'click';

const KEY = 'sfx-on';
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let out: AudioNode | null = null;
let enabled = true;
try {
  enabled = localStorage.getItem(KEY) !== '0';
} catch {
  /* storage blocked: default on */
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const c = new AC();
  ctx = c;

  // 1 s of white noise, reused (from a random offset) by every sound.
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Output: dry + a short, dark room reverb, then a gentle limiter.
  const bus = c.createGain();
  bus.gain.value = 0.9;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  const verb = c.createConvolver();
  verb.buffer = roomImpulse(c, 0.42);
  const verbTone = c.createBiquadFilter();
  verbTone.type = 'lowpass';
  verbTone.frequency.value = 4200;
  const wet = c.createGain();
  wet.gain.value = 0.16;
  bus.connect(comp);
  bus.connect(verb).connect(verbTone).connect(wet).connect(comp);
  comp.connect(c.destination);
  out = bus;
  return c;
}

/** Decaying stereo noise: a small, soft room. */
function roomImpulse(c: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return buf;
}

/** Call once: the first click/tap/key anywhere unlocks audio. */
export function initSound() {
  const unlock = () => {
    const c = getCtx();
    if (c && c.state !== 'running') void c.resume();
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });
  // Some browsers allow sound straight away (e.g. a site you've used before).
  try {
    const c = getCtx();
    if (c && c.state !== 'running') void c.resume().catch(() => {});
  } catch {
    /* ignore */
  }
}

export const soundEnabled = () => enabled;

export function setSoundEnabled(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) {
    const c = getCtx();
    if (c && c.state !== 'running') void c.resume();
  }
}

/* ── Building blocks ────────────────────────────────────────────────────── */

interface Burst {
  at: number;
  dur: number;
  gain: number;
  type: BiquadFilterType;
  freq: number;
  /** Optional sweep target for the filter frequency. */
  freqEnd?: number;
  q?: number;
  attack?: number;
}

/** A filtered slice of noise with a fast attack and an exponential tail. */
function burst(c: AudioContext, b: Burst) {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = rand(0.92, 1.08);
  const f = c.createBiquadFilter();
  f.type = b.type;
  f.frequency.setValueAtTime(b.freq, b.at);
  if (b.freqEnd) f.frequency.exponentialRampToValueAtTime(b.freqEnd, b.at + b.dur);
  f.Q.value = b.q ?? 0.8;
  const g = c.createGain();
  const a = b.attack ?? 0.002;
  g.gain.setValueAtTime(0.0001, b.at);
  g.gain.exponentialRampToValueAtTime(b.gain, b.at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, b.at + b.dur);
  src.connect(f).connect(g).connect(out!);
  src.start(b.at, rand(0, 0.7), b.dur + 0.05);
}

/** A short decaying sine: the "ring" of a clay chip. */
function ring(c: AudioContext, at: number, freq: number, dur: number, gain: number) {
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, at);
  o.frequency.exponentialRampToValueAtTime(freq * 0.985, at + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out!);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** One clay chip hitting another: a sharp click plus a few inharmonic partials. */
function chip(c: AudioContext, at: number, level: number, pitch = 1) {
  const p = pitch * rand(0.97, 1.03);
  burst(c, { at, dur: 0.008, gain: level * 0.9, type: 'highpass', freq: 3200 });
  ring(c, at, 2750 * p, 0.075, level * 0.32);
  ring(c, at, 4150 * p, 0.05, level * 0.2);
  ring(c, at, 6100 * p, 0.035, level * 0.12);
  burst(c, { at, dur: 0.03, gain: level * 0.25, type: 'bandpass', freq: 1700 * p, q: 1.2 });
}

/* ── The sounds ─────────────────────────────────────────────────────────── */

export function play(kind: Sfx) {
  if (!enabled) return;
  const c = ctx;
  if (!c || !noise || !out || c.state !== 'running') return;
  const t = c.currentTime + 0.005;

  switch (kind) {
    case 'shuffle': {
      // A riffle: ~34 card edges slapping together, quick in the middle, with a papery body under it.
      const n = 34;
      const len = 0.62;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const at = t + len * (u - 0.18 * Math.sin(Math.PI * u)) + rand(-0.004, 0.004);
        const g = rand(0.07, 0.15) * (0.6 + 0.4 * Math.sin(Math.PI * u));
        burst(c, { at, dur: rand(0.007, 0.012), gain: g, type: 'highpass', freq: rand(2200, 3400) });
        burst(c, { at, dur: 0.02, gain: g * 0.5, type: 'bandpass', freq: rand(1200, 1800), q: 1.1 });
      }
      burst(c, { at: t, dur: len + 0.05, gain: 0.035, type: 'bandpass', freq: 2200, q: 0.6, attack: 0.08 });
      // The cards settle square at the end.
      burst(c, { at: t + len + 0.05, dur: 0.05, gain: 0.12, type: 'lowpass', freq: 900 });
      break;
    }
    case 'deal': {
      // Slide across felt (brightening as it speeds up), then a soft landing.
      burst(c, { at: t, dur: 0.12, gain: 0.18, type: 'bandpass', freq: 800, freqEnd: 2800, q: 0.7, attack: 0.02 });
      burst(c, { at: t + 0.1, dur: 0.035, gain: 0.16, type: 'lowpass', freq: 1100 });
      burst(c, { at: t + 0.1, dur: 0.008, gain: 0.05, type: 'highpass', freq: 3500 });
      break;
    }
    case 'flip': {
      // The edge snaps as the card turns, then the face slaps down.
      burst(c, { at: t, dur: 0.012, gain: 0.2, type: 'highpass', freq: 2600 });
      burst(c, { at: t + 0.004, dur: 0.05, gain: 0.12, type: 'bandpass', freq: 1500, q: 0.9 });
      burst(c, { at: t + 0.06, dur: 0.03, gain: 0.1, type: 'lowpass', freq: 1000 });
      break;
    }
    case 'open':
      // A chip dropped onto a short stack: one clack and a couple of settling taps.
      chip(c, t, 0.32);
      chip(c, t + 0.05, 0.18, 1.04);
      chip(c, t + 0.085, 0.08, 0.98);
      break;
    case 'close':
      chip(c, t, 0.16, 0.92);
      break;
    case 'click':
      chip(c, t, 0.1, 1.08);
      break;
  }
}
