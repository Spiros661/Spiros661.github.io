/**
 * DOM layered over the WebGL canvas: name, the board panel (flip cards → projects)
 * and the simulation stats. Driven by the same scroll progress `p` as the 3D scene.
 * Writes to the DOM only when a value actually changes, so it's cheap every frame.
 *
 * The overlay owns which board card is zoomed in on. The scene just animates it:
 * a click on a 3D card calls `focus(i)`, which updates the panel and then tells
 * the scene via `onFocus`.
 */
import { comingSoon, hero, isPlaceholder, projects, shown } from '../content';
import type { DealResult } from '../lib/equityJobs';
import { cardsHtml, esc } from '../sections/render';
import { DEAL, TL, seg, smooth } from './timeline';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const fmtInt = (n: number) => n.toLocaleString('en-US');

export class HeroOverlay {
  /** Set by main.ts once the 3D scene exists. */
  onFocus: ((i: number) => void) | null = null;
  /** Set by main.ts: replay the deal. */
  onRedeal: (() => void) | null = null;

  private panels: Record<string, HTMLElement> = {};
  private buttons: HTMLButtonElement[];
  private reveal: HTMLElement;
  private hand: HTMLElement;
  private hint: HTMLElement;
  private simN: HTMLElement;
  private simSe: HTMLElement;
  private data: DealResult | null = null;
  private focused = -1;
  private lastP = 0;
  private cache = new Map<unknown, string>();

  constructor(private root: HTMLElement, private staticMode: boolean) {
    root.querySelectorAll<HTMLElement>('[data-ov]').forEach((el) => (this.panels[el.dataset.ov!] = el));
    this.buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-flip]')];
    this.reveal = root.querySelector('[data-reveal]')!;
    this.hand = root.querySelector('[data-board-hand]')!;
    this.hint = root.querySelector('[data-board-hint]')!;
    this.simN = root.querySelector('[data-sim-n]')!;
    this.simSe = root.querySelector('[data-sim-se]')!;
    this.buttons.forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.flip);
        this.focus(this.focused === i ? -1 : i);
      }),
    );
    root.querySelector('[data-redeal]')?.addEventListener('click', () => {
      this.focus(-1);
      this.onRedeal?.();
    });
    this.reveal.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-close]')) this.focus(-1);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.focused >= 0) this.focus(-1);
    });
    if (staticMode) root.classList.add('is-static');
  }

  /** Switch to the still layout (reduced motion, or no WebGL available). */
  setStatic() {
    this.staticMode = true;
    this.root.classList.add('is-static');
    this.update(TL.staticFrame);
  }

  /** Zoom in on board card `i` (or out, with -1). Called by the buttons and by clicks on the 3D cards. */
  focus(i: number) {
    if (i >= this.buttons.length) return;
    if (i >= 0 && !this.inBoardWindow(this.lastP)) return;
    this.focused = i;
    this.buttons.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(j === i));
      b.classList.toggle('is-current', j === i);
    });
    if (i >= 0) this.showProject(i);
    else this.reveal.innerHTML = '';
    this.root.classList.toggle('has-focus', i >= 0);
    this.onFocus?.(i);
  }

  getFocus() {
    return this.focused;
  }

  private inBoardWindow(p: number) {
    return this.staticMode || (p >= TL.interactive[0] - 0.02 && p <= TL.interactive[1]);
  }

  private showProject(i: number) {
    const p = projects[i];
    const card = hero.deal.board[i];
    if (!p) return;
    this.reveal.innerHTML = `
      <p class="board__meta mono dim">${esc(hero.boardStreets[i] ?? '')} · ${cardsHtml([card])}</p>
      <h2 class="board__title">${esc(shown(p.title))}</h2>
      <p class="board__desc">${esc(shown(p.description, comingSoon))}</p>
      ${p.tags.length ? `<ul class="tags mono board__tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <p class="board__links mono">
        <a class="link" href="#project-${p.id}">${esc(hero.revealDetails)} <span class="arrow" aria-hidden="true">↓</span></a>
        ${
          isPlaceholder(p.repo)
            ? ''
            : `<a class="link" href="${esc(p.repo)}" target="_blank" rel="noopener noreferrer">Source <span class="arrow" aria-hidden="true">↗</span></a>`
        }
        <button type="button" class="link board__close" data-close>${esc(hero.closeLabel)} <span class="arrow" aria-hidden="true">×</span></button>
      </p>`;
  }

  setData(d: DealResult) {
    this.data = d;
    this.set(this.root.querySelector('[data-sim-paths]')!, fmtInt(d.paths));
    this.set(this.root.querySelector('[data-sim-truth]')!, pct(d.truth));
  }

  /** p = scroll progress; dealT = seconds into the deal (no scene yet → 0, static → done). */
  update(p: number, dealT = this.staticMode ? DEAL.end : 0) {
    const u = TL.ui;
    const s = this.staticMode;
    this.fade('title', s ? 1 : 1 - seg(p, ...u.title));
    this.fade('hint', s ? 0 : seg(dealT, DEAL.end - 0.6, DEAL.end) * (1 - seg(p, ...u.hint)));
    this.fade('board', s ? 1 : seg(dealT, 0.6, 1.1) * (1 - seg(p, ...u.boardOut)));
    this.fade('sim', s ? 0 : seg(p, ...u.simIn) * (1 - seg(p, ...u.simOut)));
    this.fade('floor', s ? 0 : seg(p, ...u.floorIn));
    this.lastP = p;
    // Royal-flush label once the flop has turned over; zoom resets if you scroll away from the board.
    const showHand = s || dealT >= DEAL.handIn;
    if (this.hand.dataset.on !== String(showHand)) {
      this.hand.dataset.on = String(showHand);
      this.hand.classList.toggle('is-on', showHand);
    }
    if (this.focused >= 0 && !this.inBoardWindow(p)) this.focus(-1);
    this.hint.hidden = this.focused >= 0;

    const d = this.data;
    if (!d) return;
    // Simulation panel: trials-per-path counts up with the particle morph.
    const m = smooth(seg(p, ...TL.morph));
    const n = Math.max(1, Math.round(d.trialsPerPath * m * m));
    this.set(this.simN, fmtInt(n));
    const se = Math.sqrt((d.truth * (1 - d.truth)) / n);
    this.set(this.simSe, `±${(se * 100).toFixed(2)}%`);
  }

  private fade(key: string, o: number) {
    const el = this.panels[key];
    if (!el) return;
    const v = o.toFixed(3);
    if (el.dataset.o === v) return;
    el.dataset.o = v;
    el.style.opacity = v;
    el.style.transform = `translate3d(0, ${((1 - o) * 12).toFixed(1)}px, 0)`;
    el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
  }

  private set(el: HTMLElement, text: string) {
    if (this.cache.get(el) === text) return;
    this.cache.set(el, text);
    el.textContent = text;
  }
}
