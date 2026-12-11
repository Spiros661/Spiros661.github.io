/**
 * One screen: seven cards on a table. Click a card (or pick it from the dock)
 * and it glides to the centre and flips over: the details are on its back.
 * Esc, × or a click on the table turns it back; ← / → flip to the next card,
 * and 1–7 open one directly.
 */
import './styles/main.css';
import { cards, isPlaceholder, site, table } from './content';
import type { HeroScene } from './hero/scene';
import { DEAL } from './hero/timeline';
import { parseCard } from './lib/cards';
import { initSound, play, setSoundEnabled, soundEnabled } from './lib/sound';
import { esc, hydrateDetails, pip, renderDetails } from './ui/details';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lite = matchMedia('(max-width: 760px), (pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const app = $('#app');
const flip = $('#flip');
const flipcard = $('#flipcard');
const panelBody = $('#panel-body');
const dock = $('#dock');

/* ── Static markup ──────────────────────────────────────────────────────── */

$('#intro').innerHTML = `
  <p class="intro__kicker mono">${esc(table.kicker)}</p>
  <h1 class="intro__name">${esc(table.name)}</h1>
  <p class="intro__line">${esc(table.oneLiner)}</p>`;

$('#tools').innerHTML = `
  <button type="button" class="tool" data-redeal>${esc(table.redealLabel)} <span aria-hidden="true">↻</span></button>
  <button type="button" class="tool tool--icon" data-sound aria-pressed="true">
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor"/><path class="sound-on" d="M13 7.2a4 4 0 0 1 0 5.6M15.2 5a7 7 0 0 1 0 10" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/><path class="sound-off" d="M13 7.5l5 5M18 7.5l-5 5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
  </button>`;

const hand = [...cards.slice(0, 5).map((c) => pip(c.code))].join(' ');
$('#hint').innerHTML = `<span class="hint__pick">${esc(table.hint)}</span><span class="hint__hand">${hand} <span class="dim">·</span> ${esc(
  table.handLabel,
)}</span>`;

dock.innerHTML = cards
  .map(
    (c, i) => `<button type="button" class="dock__btn${i === 2 ? ' dock__btn--board' : ''}" data-card="${i}" aria-haspopup="dialog">
      ${pip(c.code)}<span class="dock__name">${esc(c.face)}</span></button>`,
  )
  .join('');

const year = new Date().getFullYear();
$('#foot').innerHTML = `${
  site.quietLink ? `<a href="${esc(site.quietLink)}" class="foot__quiet">©</a>` : '©'
} ${year} ${esc(site.name)}`;

if (import.meta.env.DEV) {
  for (const c of cards)
    for (const b of c.blocks)
      if (b.type === 'links') for (const l of b.items) if (isPlaceholder(l.url)) console.warn(`[placeholder] ${c.id}: ${l.label}`);
}

/* ── Sound ──────────────────────────────────────────────────────────────── */

initSound();
const soundBtn = $<HTMLButtonElement>('[data-sound]');
const syncSoundBtn = () => {
  const label = soundEnabled() ? table.soundOnLabel : table.soundOffLabel;
  soundBtn.setAttribute('aria-pressed', String(soundEnabled()));
  soundBtn.setAttribute('aria-label', label);
  soundBtn.title = label;
};
syncSoundBtn();
soundBtn.addEventListener('click', () => {
  setSoundEnabled(!soundEnabled());
  syncSoundBtn();
  play('click');
});

/* ── Open, flip, close ──────────────────────────────────────────────────── */

let scene: HeroScene | null = null;
/** The card the visitor asked for (-1 = none). */
let focused = -1;
/** The card whose back is on screen right now (-1 = none). */
let showing = -1;
let animating = false;
let lastTrigger: HTMLElement | null = null;

/** Card proportions (matches the 3D cards: 2.5 × 3.5). */
const RATIO = 0.64 / 0.896;

/** Where the opened card sits: centred, as big as the screen comfortably allows. */
function cardRect() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const m = W < 760 ? 14 : 30;
  let h = Math.min(H - 2 * m, 860);
  let w = h * RATIO;
  if (w > W - 2 * m) {
    w = W - 2 * m;
    h = w / RATIO;
  }
  // Short, wide windows (e.g. a big browser zoom on a laptop): a card-shaped back would be a
  // narrow strip, so let it widen. Only the height has to match the 3D card, because the
  // hand-off happens edge-on.
  if (H < 560) w = Math.min(W - 2 * m, Math.max(w, Math.min(560, W * 0.66)));
  return { cx: W / 2, cy: H / 2, w, h };
}

function layoutCard() {
  const r = cardRect();
  // The 3D card face is drawn 2.5% in from its edges, so the HTML card is inset to match.
  const inset = r.h * RATIO * 0.05;
  const w = r.w - inset;
  const h = r.h - inset;
  Object.assign(flipcard.style, {
    left: `${r.cx - w / 2}px`,
    top: `${r.cy - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
  });
  // Corner radius follows the card's height, so a widened card keeps the same corners as the 3D one.
  flipcard.style.setProperty('--r', `${(h * RATIO * 0.075).toFixed(1)}px`);
  // Scale type with the card, so a big card on a big screen isn't mostly empty.
  flipcard.style.setProperty('--u', `${Math.max(0.82, Math.min(1.12, r.w / 520))}`);
  scene?.setShowcase({ cx: r.cx, cy: r.cy, h: r.h });
}

/** CSS perspective that matches the 3D camera (35° field of view), so the hand-off is seamless. */
const persp = () => `perspective(${(window.innerHeight / (2 * Math.tan((17.5 * Math.PI) / 180))).toFixed(0)}px)`;

function turn(from: number, to: number, ms: number, easing: string): Promise<void> {
  if (reduced) return Promise.resolve();
  const a = flipcard.animate([{ transform: `${persp()} rotateY(${from}deg)` }, { transform: `${persp()} rotateY(${to}deg)` }], {
    duration: ms,
    easing,
    fill: 'forwards',
  });
  return a.finished.then(() => a.cancel());
}

function fill(i: number) {
  const c = cards[i];
  panelBody.innerHTML = renderDetails(c);
  hydrateDetails(panelBody);
  panelBody.scrollTop = 0;
  const corner = pip(c.code);
  $('#fc-tl').innerHTML = corner;
  $('#fc-br').innerHTML = corner;
  $('#fc-count').textContent = `${i + 1} / ${cards.length}`;
  for (const d of [-1, 1]) $(`[data-step-label="${d}"]`).textContent = cards[(i + d + cards.length) % cards.length].face;
}

/** Second half of the flip: the card back turns in from edge-on. */
async function showBack(i: number) {
  showing = i;
  fill(i);
  flip.hidden = false;
  play('flip');
  animating = true;
  await turn(-90, 0, 320, 'cubic-bezier(0.2, 0.75, 0.3, 1)');
  animating = false;
  if (showing === i) panelBody.querySelector<HTMLElement>('#panel-title')?.focus({ preventScroll: true });
}

function onFlipped(i: number) {
  if (i === focused && showing !== i) void showBack(i);
}

async function open(i: number, trigger?: HTMLElement | null) {
  if (animating || i < 0 || i >= cards.length || i === focused) return;
  if (focused < 0) {
    focused = i;
    lastTrigger = trigger ?? (document.activeElement as HTMLElement | null);
    app.classList.add('is-open');
    layoutCard();
    play('deal');
    if (scene) scene.setFocus(i);
    else void showBack(i);
    return;
  }
  // Already open: spin the card over to the next one.
  focused = i;
  if (showing < 0) return scene?.setFocus(i); // still gliding in: retarget
  animating = true;
  await turn(0, 90, 180, 'cubic-bezier(0.5, 0, 0.9, 0.5)');
  scene?.swapFocus(i);
  animating = false;
  await showBack(i);
}

async function close() {
  if (animating || focused < 0) return;
  focused = -1;
  app.classList.remove('is-open');
  if (showing >= 0) {
    animating = true;
    play('flip');
    await turn(0, -90, 200, 'cubic-bezier(0.5, 0, 0.9, 0.5)');
    flip.hidden = true;
    showing = -1;
    animating = false;
  }
  scene?.setFocus(-1);
  window.setTimeout(() => play('deal'), 220);
  lastTrigger?.focus({ preventScroll: true });
  lastTrigger = null;
}

const step = (d: number) => open((focused + d + cards.length) % cards.length);

dock.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-card]');
  if (b) void open(Number(b.dataset.card), b);
});
flipcard.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const s = t.closest<HTMLElement>('[data-step]');
  if (s) return void step(Number(s.dataset.step));
  if (t.closest('[data-close]')) void close();
});
document.addEventListener('keydown', (e) => {
  // Keep Tab inside the open card, like any dialog.
  if (e.key === 'Tab' && showing >= 0) {
    const items = [...flipcard.querySelectorAll<HTMLElement>('a[href], button, [tabindex="0"]')].filter((el) => el.offsetParent);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!flipcard.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') return void close();
  if (focused >= 0 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    return void step(e.key === 'ArrowRight' ? 1 : -1);
  }
  const n = Number(e.key);
  if (n >= 1 && n <= cards.length) void open(n - 1);
});
window.addEventListener('resize', () => focused >= 0 && layoutCard());

/* ── The 3D table ───────────────────────────────────────────────────────── */

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function fallback() {
  app.classList.add('no-webgl', 'is-dealt', 'has-hand');
}

let dealtShown = false;
let handShown = false;
function onFrame(dealT: number) {
  const dealt = dealT >= DEAL.end - 0.5;
  if (dealt !== dealtShown) app.classList.toggle('is-dealt', (dealtShown = dealt));
  const handOn = dealT >= DEAL.handIn;
  if (handOn !== handShown) app.classList.toggle('has-hand', (handShown = handOn));
}

async function initScene() {
  const canvas = $<HTMLCanvasElement>('.stage');
  if (!hasWebGL()) return fallback();
  try {
    const { HeroScene } = await import('./hero/scene');
    scene = await HeroScene.create({
      canvas,
      lite,
      staticMode: reduced,
      accent: site.accent,
      background: site.background,
      dealt: cards.map((c) => parseCard(c.code)),
      faces: cards.map((c) => ({ card: parseCard(c.code), street: c.street, title: c.face, label: c.street })),
      onCardClick: (i) => {
        if (i >= 0) void open(i, dock.querySelector<HTMLElement>(`[data-card="${i}"]`));
        else if (focused >= 0) void close();
      },
      onFlipped,
      onHover: (i) => dock.querySelectorAll('.dock__btn').forEach((b, j) => b.classList.toggle('is-hover', j === i)),
      onSound: (kind) => play(kind),
      onFrame,
    });
  } catch (e) {
    console.error('[scene]', e);
    return fallback();
  }
  const s = scene;
  // Tell the scene how much room the name (top) and the hint + dock (bottom) take,
  // so the cards sit in the space between them at any window size or zoom level.
  const fitTable = () => {
    const top = $('#intro').getBoundingClientRect().bottom + 16;
    const bottom = window.innerHeight - $('#hint').getBoundingClientRect().top + 12;
    s.setInsets(top, bottom);
  };
  fitTable();
  void document.fonts.ready.then(fitTable);
  canvas.classList.add('is-ready');
  if (focused >= 0) {
    layoutCard();
    s.setFocus(focused);
  }

  let t = 0;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      s.resize();
      fitTable();
      if (focused >= 0) layoutCard();
    }, 60);
  }).observe(canvas);

  if (!lite && !reduced) {
    window.addEventListener(
      'pointermove',
      (e) => s.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1)),
      { passive: true },
    );
  }

  $('[data-redeal]').addEventListener('click', () => {
    if (focused >= 0) void close();
    dealtShown = handShown = false;
    app.classList.remove('is-dealt', 'has-hand');
    s.redeal();
  });
}

if (reduced) app.classList.add('is-reduced');
requestAnimationFrame(() => setTimeout(initScene, 0));
