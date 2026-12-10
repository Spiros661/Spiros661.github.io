/**
 * Smooth scrolling (Lenis) + scroll-driven animation (GSAP ScrollTrigger).
 *
 * ScrollTrigger watches an element's position relative to the viewport and turns it
 * into a progress value (0..1) between a `start` and `end` marker. We use it twice:
 *  1. The hero: progress through its tall wrapper → fed to the 3D scene as `p`.
 *  2. Reveals: when a block enters the viewport, tween it from faded/offset to rest.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

export interface ScrollOptions {
  reduced: boolean;
  onHeroProgress: (p: number) => void;
}

let lenis: Lenis | null = null;

export function initScroll({ reduced, onHeroProgress }: ScrollOptions) {
  if (!reduced) {
    lenis = new Lenis({ duration: 1.1, easing: (t) => 1 - Math.pow(1 - t, 3) });
    // Drive Lenis from GSAP's ticker so both share one requestAnimationFrame.
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis?.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  // 1. Hero progress. The wrapper is tall (500vh) and its inner stage is position:sticky,
  //    so the canvas stays put while this progress runs 0 → 1.
  ScrollTrigger.create({
    trigger: '#top',
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => onHeroProgress(self.progress),
  });

  // Header gets a hairline + backdrop once you leave the very top.
  const header = document.getElementById('site-header')!;
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 80);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // 2. Reveals, batched so items entering together stagger nicely.
  if (!reduced) {
    gsap.set('.reveal', { autoAlpha: 0, y: 28 });
    ScrollTrigger.batch('.reveal', {
      start: 'top 88%',
      once: true,
      onEnter: (els) =>
        gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true }),
    });
  }

  // In-page links scroll smoothly and move focus for keyboard/screen-reader users.
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href')!;
    const target = id === '#top' ? document.body : document.querySelector<HTMLElement>(id);
    if (!target) return;
    e.preventDefault();
    const focusTarget = id === '#top' ? document.querySelector<HTMLElement>('#main')! : target;
    const done = () => {
      if (!focusTarget.hasAttribute('tabindex')) focusTarget.setAttribute('tabindex', '-1');
      focusTarget.focus({ preventScroll: true });
    };
    if (lenis) lenis.scrollTo(id === '#top' ? 0 : target, { offset: -40, onComplete: done });
    else {
      (id === '#top' ? document.documentElement : target).scrollIntoView({ behavior: 'auto' });
      done();
    }
    history.replaceState(null, '', id);
  });

  // Fonts and lazy content change heights → recompute trigger positions.
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

export function refreshScroll() {
  ScrollTrigger.refresh();
}

export { gsap, ScrollTrigger };
