/**
 * Card sounds, synthesised with the Web Audio API (no audio files to download).
 *
 * Browsers only allow sound after the visitor has interacted with the page
 * (a click, tap or key press), so a deal that starts on page load is silent on
 * a first visit. Sounds start working from the first interaction onwards.
 * The on/off choice is remembered per browser.
 */
export type Sfx = 'deal' | 'flip' | 'click';

const KEY = 'sfx-on';
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
try {
  enabled = localStorage.getItem(KEY) !== '0';
} catch {
  /* storage blocked: default on */
}

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  // 0.25 s of white noise, reused for every sound.
  noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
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

/** A filtered noise burst: bright and short for a dealt card, softer for a flip. */
export function play(kind: Sfx) {
  if (!enabled) return;
  const c = ctx;
  if (!c || !noise || c.state !== 'running') return;
  const t = c.currentTime;
  const spec = {
    deal: { f: 2600, q: 0.9, dur: 0.07, gain: 0.35 },
    flip: { f: 1500, q: 0.7, dur: 0.11, gain: 0.25 },
    click: { f: 3400, q: 1.4, dur: 0.035, gain: 0.18 },
  }[kind];
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = spec.f * (0.9 + Math.random() * 0.2);
  bp.Q.value = spec.q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(spec.gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + spec.dur);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t, Math.random() * 0.1, spec.dur + 0.02);
}
