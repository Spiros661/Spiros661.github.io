import './styles/main.css';
import { contact, hero as heroContent, projects, shown, site } from './content';
import { HeroOverlay } from './hero/overlay';
import type { HeroScene } from './hero/scene';
import { SIM, TL } from './hero/timeline';
import { startClock } from './lib/clock';
import { parseCard } from './lib/equity';
import { initSound, play, setSoundEnabled, soundEnabled } from './lib/sound';
import { runDeal } from './lib/equityClient';
import { initScroll, refreshScroll } from './scroll';
import { renderPage, warnPlaceholders } from './sections/render';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lite =
  matchMedia('(max-width: 760px), (pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;

/* 1. Static layout + content (fast first paint; no Three.js yet) */
renderPage();
if (import.meta.env.DEV) {
  document.documentElement.classList.add('dev');
  warnPlaceholders();
}

const heroEl = document.getElementById('top')!;
const overlay = new HeroOverlay(document.getElementById('hero-overlay')!, reduced);
if (reduced) heroEl.classList.add('is-static');
overlay.update(reduced ? TL.staticFrame : 0);

/* Card sounds: header toggle, unlocked by the visitor's first click/tap/key. */
initSound();
const soundBtn = document.querySelector<HTMLButtonElement>('[data-sound]')!;
const syncSoundBtn = () => {
  const label = soundEnabled() ? heroContent.soundOnLabel : heroContent.soundOffLabel;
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

startClock(
  document.querySelector<HTMLTimeElement>('[data-clock]')!,
  document.querySelector<HTMLElement>('[data-clock-tz]'),
  contact.timeZone,
);

/* 2. Real Monte Carlo numbers, computed in a Web Worker */
const sim = lite ? SIM.lite : SIM.desktop;
const deal = runDeal({
  hole: heroContent.deal.hole,
  board: heroContent.deal.board,
  seed: SIM.seed,
  trials: SIM.trials,
  truthTrials: SIM.truthTrials,
  paths: sim.paths,
  trialsPerPath: sim.trialsPerPath,
  samples: sim.samples,
});
deal
  .then((d) => {
    overlay.setData(d);
    if (import.meta.env.DEV) console.info(`[equity] ${d.streets.map((e) => (e * 100).toFixed(1) + '%').join(' → ')} (${d.ms.toFixed(0)} ms)`);
  })
  .catch((e) => console.error('[equity]', e));

/* 3. Scroll: Lenis + ScrollTrigger. Hero progress goes to the scene (or straight to the overlay). */
let scene: HeroScene | null = null;
let heroP = 0;
initScroll({
  reduced,
  onHeroProgress: (p) => {
    heroP = p;
    if (scene) scene.setProgress(p);
    else if (!reduced && !heroEl.classList.contains('is-static')) overlay.update(p);
  },
});

/* 4. The 3D hero: loaded after first paint so text shows instantly */
function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function heroFallback() {
  heroEl.classList.add('is-static', 'no-webgl');
  overlay.setStatic();
  refreshScroll();
}

async function initHero() {
  const canvas = heroEl.querySelector<HTMLCanvasElement>('.hero__canvas')!;
  if (!hasWebGL()) return heroFallback();
  try {
    const { HeroScene } = await import('./hero/scene');
    scene = await HeroScene.create({
      canvas,
      lite,
      staticMode: reduced,
      accent: site.accent,
      background: site.background,
      deal: heroContent.deal,
      projectFaces: heroContent.deal.board.flatMap((code, i) =>
        projects[i] ? [{ card: parseCard(code), street: heroContent.boardStreets[i] ?? '', title: shown(projects[i].title) }] : [],
      ),
      holeFaces: heroContent.deal.hole.flatMap((code, i) => {
        const l = heroContent.holeLinks[i];
        return l ? [{ card: parseCard(code), street: heroContent.holeStreet, title: l.label, label: `${l.detail} ↗` }] : [];
      }),
      onCardClick: (i) => {
        play('click');
        overlay.focus(i === overlay.getFocus() ? -1 : i);
      },
      onHoleClick: (i) => {
        const l = heroContent.holeLinks[i];
        if (l) window.open(l.url, '_blank', 'noopener,noreferrer');
      },
      onSound: (kind) => play(kind),
      onFrame: (p, dealT) => overlay.update(p, dealT),
    });
  } catch (e) {
    console.error('[hero]', e);
    return heroFallback();
  }
  const s = scene;
  s.setProgress(heroP);
  // The overlay owns flip state; the scene animates it.
  overlay.onFocus = (i) => s.setFocus(i);
  overlay.onRedeal = () => s.redeal();
  if (overlay.getFocus() >= 0) s.setFocus(overlay.getFocus());
  canvas.classList.add('is-ready');
  deal.then((d) => s.setSimulation(d)).catch(() => {});

  // Only render while the hero is on screen (the scene also pauses when the tab is hidden).
  new IntersectionObserver(([e]) => s.setActive(e.isIntersecting), { rootMargin: '100px 0px' }).observe(heroEl);

  let t = 0;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = window.setTimeout(() => s.resize(), 80);
  }).observe(canvas);

  if (!lite && !reduced) {
    window.addEventListener(
      'pointermove',
      (e) => s.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1)),
      { passive: true },
    );
  }
}

requestAnimationFrame(() => setTimeout(initHero, 0));

/* 5. Below-the-fold sections load their code only when you get close */
function lazy(selector: string, load: () => Promise<unknown>) {
  const el = document.querySelector(selector);
  if (!el) return;
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      load()
        .then(() => refreshScroll())
        .catch((e) => console.error(`[lazy ${selector}]`, e));
    },
    { rootMargin: '800px 0px' },
  );
  io.observe(el);
}

lazy('#projects', () => import('./sections/previews').then((m) => m.initPreviews({ reduced })));
lazy('#cp', () => import('./sections/codeforces').then((m) => m.initCodeforces({ reduced })));
