/**
 * Small animated previews for each project card. Lazy-loaded when the Projects
 * section nears the viewport; each preview only animates while it's visible.
 */
import { projects, type ProjectPreview } from '../content';
import { convergencePaths, mulberry32, parseCard, simulateEquity } from '../lib/equity';
import { runHeadToHead } from '../lib/equityClient';
import { cardsHtml, esc } from './render';

type Of<K extends ProjectPreview['kind']> = Extract<ProjectPreview, { kind: K }>;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function initPreviews({ reduced }: { reduced: boolean }) {
  document.querySelectorAll<HTMLElement>('[data-preview]').forEach((el) => {
    const preview = projects[Number(el.dataset.preview)]?.preview;
    if (!preview) return;
    switch (preview.kind) {
      case 'placeholder':
        el.innerHTML = '<div class="pv pv-empty" aria-hidden="true"><span class="mono">Coming soon</span></div>';
        return;
      case 'equity':
        return equityPreview(el, preview, reduced);
      case 'dashboard':
        return dashboardPreview(el, preview, reduced);
      case 'declutter':
        return declutterPreview(el, preview, reduced);
      case 'bankroll':
        return bankrollPreview(el, preview, reduced);
      case 'convergence':
        return convergencePreview(el, preview, reduced);
    }
  });
}

/** Calls `cb(true/false)` as the element enters/leaves the viewport. */
function onVisible(el: Element, cb: (visible: boolean) => void) {
  new IntersectionObserver(([e]) => cb(e.isIntersecting), { threshold: 0.15 }).observe(el);
}

/* ── PokerEquityEngine: head-to-head equity bars ────────────────────────── */

function equityPreview(el: HTMLElement, p: Of<'equity'>, reduced: boolean) {
  el.innerHTML = `
  <div class="pv pv-equity">
    <div class="pv-equity__streets mono" role="group" aria-label="Street">
      ${p.labels.map((l, i) => `<button type="button" data-street="${i}" aria-pressed="false">${esc(l)}</button>`).join('')}
    </div>
    <p class="pv-equity__board mono"><span class="dim">Board</span> <span data-board>--</span></p>
    ${p.hands
      .map(
        (h, i) => `
      <div class="pv-equity__row">
        <span class="mono pv-equity__hand">${cardsHtml(h)}</span>
        <span class="pv-bar"><span class="pv-bar__fill${i === 0 ? ' is-accent' : ''}" data-bar="${i}"></span></span>
        <span class="mono pv-equity__val${i === 0 ? ' accent' : ''}" data-val="${i}">--.-%</span>
      </div>`,
      )
      .join('')}
    <p class="pv-equity__foot mono dim" data-foot>Simulating…</p>
  </div>`;

  const buttons = [...el.querySelectorAll<HTMLButtonElement>('[data-street]')];
  const bars = [...el.querySelectorAll<HTMLElement>('[data-bar]')];
  const vals = [...el.querySelectorAll<HTMLElement>('[data-val]')];
  const boardEl = el.querySelector<HTMLElement>('[data-board]')!;
  const foot = el.querySelector<HTMLElement>('[data-foot]')!;
  const trials = 6000;
  let equities: number[][] | null = null;
  let street = 0;
  let auto = !reduced;
  let timer = 0;
  let visible = false;

  const show = (s: number) => {
    street = s;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === s)));
    const board = p.streets.slice(0, s + 1).flat();
    boardEl.innerHTML = board.length ? cardsHtml(board) : '<span class="dim">(none)</span>';
    if (!equities) return;
    equities[s].forEach((e, i) => {
      bars[i].style.transform = `scaleX(${e.toFixed(4)})`;
      vals[i].textContent = `${(e * 100).toFixed(1)}%`;
    });
  };
  const schedule = () => {
    clearTimeout(timer);
    if (auto && visible) timer = window.setTimeout(() => (show((street + 1) % p.streets.length), schedule()), 2200);
  };

  buttons.forEach((b, i) =>
    b.addEventListener('click', () => {
      auto = false;
      clearTimeout(timer);
      show(i);
    }),
  );
  onVisible(el, (v) => {
    visible = v;
    schedule();
  });
  show(0);

  runHeadToHead({ hands: p.hands, streets: p.streets, seed: 42, trials })
    .then((r) => {
      equities = r.equities;
      foot.textContent = `Monte Carlo · ${trials.toLocaleString('en-US')} run-outs per street · ties split`;
      show(street);
    })
    .catch(() => (foot.textContent = 'Simulation unavailable'));
}

/* ── Dashboard: screenshot, or an animated stand-in until one is provided ─ */

function dashboardPreview(el: HTMLElement, p: Of<'dashboard'>, reduced: boolean) {
  if (!p.image.includes('[PLACEHOLDER')) {
    el.innerHTML = `<img class="pv-img" src="${esc(p.image)}" alt="${esc(p.alt)}" loading="lazy" decoding="async" />`;
    return;
  }
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const blocks = 8;
  const rng = mulberry32(11);
  const target = days.map(() => 2 + Math.floor(rng() * (blocks - 2)));
  el.innerHTML = `
  <div class="pv pv-dash" role="img" aria-label="Illustration of the dashboard: a week of pomodoro blocks filling in">
    <div class="pv-dash__top mono">
      <span><span class="dim">Focus</span> <span class="accent" data-timer>25:00</span></span>
      <span class="dim" data-count>0 / ${blocks * 7} blocks</span>
    </div>
    <div class="pv-dash__grid" aria-hidden="true">
      ${days
        .map(
          (d) => `<div class="pv-dash__col"><span class="mono dim">${d}</span>${'<i></i>'.repeat(blocks)}</div>`,
        )
        .join('')}
    </div>
    <div class="pv-dash__rows mono" aria-hidden="true">
      <span><span class="dim">Canvas</span> deadlines synced to calendar</span>
      <span><span class="dim">Practice</span> problems logged per day</span>
    </div>
  </div>`;
  const cols = [...el.querySelectorAll<HTMLElement>('.pv-dash__col')].map((c) => [...c.querySelectorAll('i')]);
  const timerEl = el.querySelector<HTMLElement>('[data-timer]')!;
  const countEl = el.querySelector<HTMLElement>('[data-count]')!;
  const order: [number, number][] = [];
  target.forEach((n, d) => {
    for (let b = 0; b < n; b++) order.push([d, b]);
  });
  let step = 0;
  let secs = 25 * 60;
  let interval = 0;
  const render = () => {
    cols.forEach((c) => c.forEach((i) => i.classList.remove('on')));
    order.slice(0, step).forEach(([d, b]) => cols[d][b].classList.add('on'));
    countEl.textContent = `${Math.min(step, order.length)} / ${blocks * 7} blocks`;
  };
  if (reduced) {
    step = order.length;
    render();
    return;
  }
  onVisible(el, (v) => {
    clearInterval(interval);
    if (!v) return;
    interval = window.setInterval(() => {
      secs = secs <= 0 ? 25 * 60 : secs - 37;
      timerEl.textContent = `${String(Math.floor(Math.max(0, secs) / 60)).padStart(2, '0')}:${String(Math.max(0, secs) % 60).padStart(2, '0')}`;
      if (Math.random() < 0.35) {
        step = step >= order.length + 6 ? 0 : step + 1;
        render();
      }
    }, 120);
  });
}

/* ── LeetCode Declutter: before/after toggle ────────────────────────────── */

const LOCK_SVG =
  '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1" fill="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor" fill="none" stroke-width="1.2"/></svg>';

function declutterPreview(el: HTMLElement, p: Of<'declutter'>, reduced: boolean) {
  el.innerHTML = `
  <div class="pv pv-dc">
    <div class="pv-dc__bar mono">
      <span class="dim">Problem list</span>
      <button type="button" class="pv-toggle" aria-pressed="false">Declutter <span class="pv-toggle__state">Off</span></button>
    </div>
    <ul class="pv-dc__list mono">
      ${p.rows
        .map(
          (r) => `
        <li class="pv-dc__row" data-status="${r.status}">
          <span class="pv-dc__st" aria-label="${r.status}">${r.status === 'solved' ? '✓' : r.status === 'locked' ? LOCK_SVG : ''}</span>
          <span class="pv-dc__title">${esc(r.title)}</span>
          <span class="pv-dc__diff dim">${r.difficulty}</span>
        </li>`,
        )
        .join('')}
    </ul>
    <p class="pv-dc__foot mono dim" data-foot></p>
  </div>`;
  const btn = el.querySelector<HTMLButtonElement>('.pv-toggle')!;
  const state = btn.querySelector<HTMLElement>('.pv-toggle__state')!;
  const rows = [...el.querySelectorAll<HTMLElement>('.pv-dc__row')];
  const foot = el.querySelector<HTMLElement>('[data-foot]')!;
  let on = false;
  let auto = !reduced;
  let timer = 0;
  const set = (v: boolean) => {
    on = v;
    btn.setAttribute('aria-pressed', String(v));
    state.textContent = v ? 'On' : 'Off';
    let hidden = 0;
    rows.forEach((r) => {
      const hide = v && r.dataset.status !== 'todo';
      r.classList.toggle('is-hidden', hide);
      r.setAttribute('aria-hidden', String(hide));
      if (hide) hidden++;
    });
    foot.textContent = v ? `${hidden} hidden · ${rows.length - hidden} worth doing next` : `${rows.length} problems`;
  };
  btn.addEventListener('click', () => {
    auto = false;
    clearInterval(timer);
    set(!on);
  });
  onVisible(el, (v) => {
    clearInterval(timer);
    if (v && auto) timer = window.setInterval(() => set(!on), 2600);
  });
  set(false);
}

/* ── Betting simulator: bankroll paths under Martingale ─────────────────── */

function bankrollPreview(el: HTMLElement, p: Of<'bankroll'>, reduced: boolean) {
  el.innerHTML = `
  <div class="pv pv-bank">
    <canvas role="img" aria-label="${esc(
      `${p.paths} simulated ${p.strategy} bankroll paths over ${p.rounds} even-money bets with win probability ${p.winProbability.toFixed(3)}`,
    )}"></canvas>
    <div class="pv-bank__labels mono">
      <span><span class="dim">${esc(p.strategy)} · p = ${p.winProbability.toFixed(3)} · ${p.paths} paths</span></span>
      <span><span class="dim">Ruined</span> <span class="accent" data-ruin>0</span><span class="dim">/${p.paths}</span></span>
    </div>
  </div>`;
  const canvas = el.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const ruinEl = el.querySelector<HTMLElement>('[data-ruin]')!;
  const fg = css('--fg') || '#ecebe6';
  const accent = css('--accent') || '#46e08a';
  const rule = 'rgba(236,235,230,0.14)';

  let w = 0, h = 0, dpr = 1;
  let seed = 1;
  let raf = 0;
  let shown = 0;
  let hold = 0;
  let last = 0;
  let paths: Float32Array[] = [];
  let ruinAt: number[] = [];
  let yMax = 1;

  const simulate = () => {
    const rng = mulberry32(seed++);
    paths = [];
    ruinAt = [];
    for (let j = 0; j < p.paths; j++) {
      const b = new Float32Array(p.rounds + 1);
      let bank = p.startBankroll;
      let bet = p.baseBet;
      let ruined = -1;
      b[0] = bank;
      for (let r = 1; r <= p.rounds; r++) {
        if (bank > 0) {
          const stake = Math.min(bet, bank);
          if (rng() < p.winProbability) {
            bank += stake;
            bet = p.baseBet; // Martingale: reset after a win…
          } else {
            bank -= stake;
            bet *= 2; // …double after a loss.
          }
          if (bank <= 0 && ruined < 0) ruined = r;
        }
        b[r] = bank;
      }
      paths.push(b);
      ruinAt.push(ruined);
    }
    yMax = Math.max(p.startBankroll * 1.6, ...paths.map((b) => Math.max(...b))) * 1.05;
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };

  const draw = (upTo: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padT = 36, padB = 14, padX = 14;
    const X = (r: number) => padX + (r / p.rounds) * (w - padX * 2);
    const Y = (v: number) => padT + (1 - v / yMax) * (h - padT - padB);
    // Start bankroll + ruin line.
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, Y(p.startBankroll));
    ctx.lineTo(w - padX, Y(p.startBankroll));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(padX, Y(0));
    ctx.lineTo(w - padX, Y(0));
    ctx.stroke();

    const n = Math.floor(upTo);
    let ruined = 0;
    paths.forEach((b, j) => {
      const dead = ruinAt[j] >= 0 && ruinAt[j] <= n;
      if (dead) ruined++;
      ctx.strokeStyle = fg;
      ctx.globalAlpha = dead ? 0.16 : 0.42;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const end = dead ? ruinAt[j] : n;
      for (let r = 0; r <= end; r++) {
        if (r === 0) ctx.moveTo(X(r), Y(b[r]));
        else ctx.lineTo(X(r), Y(b[r]));
      }
      ctx.stroke();
      if (dead) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = fg;
        ctx.fillRect(X(ruinAt[j]) - 1.5, Y(0) - 1.5, 3, 3);
      }
    });
    // Mean bankroll across all paths: the expected value, drifting down.
    ctx.globalAlpha = 1;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let r = 0; r <= n; r++) {
      let s = 0;
      for (const b of paths) s += b[r];
      const y = Y(s / paths.length);
      if (r === 0) ctx.moveTo(X(r), y);
      else ctx.lineTo(X(r), y);
    }
    ctx.stroke();
    ruinEl.textContent = String(ruined);
  };

  resize();
  simulate();
  new ResizeObserver(() => {
    resize();
    draw(reduced ? p.rounds : shown);
  }).observe(canvas);

  if (reduced) {
    draw(p.rounds);
    return;
  }

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (shown < p.rounds) shown = Math.min(p.rounds, shown + dt * (p.rounds / 5));
    else if ((hold += dt) > 1.8) {
      hold = 0;
      shown = 0;
      simulate();
    }
    draw(shown);
  };
  onVisible(el, (v) => {
    cancelAnimationFrame(raf);
    last = 0;
    if (v) raf = requestAnimationFrame(tick);
  });
}

/* ── spiros.me: Monte Carlo paths converging (2D replay of the hero) ────── */

function convergencePreview(el: HTMLElement, p: Of<'convergence'>, reduced: boolean) {
  el.innerHTML = `
  <div class="pv pv-bank">
    <canvas role="img" aria-label="${esc(
      `${p.paths} independent Monte Carlo estimates of ${p.hand.join('')} equity converging on the true value`,
    )}"></canvas>
    <div class="pv-bank__labels mono">
      <span class="dim">${cardsHtml(p.hand)} vs random · ${p.paths} paths</span>
      <span><span class="dim">n =</span> <span data-n>0</span></span>
    </div>
  </div>`;
  const canvas = el.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const nEl = el.querySelector<HTMLElement>('[data-n]')!;
  const fg = css('--fg') || '#ecebe6';
  const muted = css('--muted') || '#9a9ca3';
  const accent = css('--accent') || '#46e08a';
  const hand = p.hand.map(parseCard);
  const truth = simulateEquity([hand, null], [], 20000, mulberry32(7))[0];
  const samples = 90;

  let w = 0, h = 0, dpr = 1;
  let seed = 1;
  let data = convergencePaths(hand, [], p.paths, p.trialsPerPath, samples, mulberry32(seed));
  let shown = reduced ? samples - 1 : 0;
  let hold = 0, last = 0, raf = 0;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padT = 40, padB = 18, padL = 14, padR = 58;
    const span = 0.22;
    const X = (s: number) => padL + (s / (samples - 1)) * (w - padL - padR);
    const Y = (e: number) => padT + (0.5 - Math.max(-0.5, Math.min(0.5, (e - truth) / (2 * span)))) * (h - padT - padB);
    const n = Math.floor(shown);
    ctx.lineWidth = 1;
    ctx.strokeStyle = fg;
    for (let j = 0; j < p.paths; j++) {
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      for (let s = 0; s <= n; s++) {
        const y = Y(data.estimates[j * samples + s]);
        if (s === 0) ctx.moveTo(X(s), y);
        else ctx.lineTo(X(s), y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(padL, Y(truth));
    ctx.lineTo(w - padR, Y(truth));
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${(truth * 100).toFixed(1)}%`, w - padR + 8, Y(truth));
    ctx.fillStyle = muted;
    ctx.fillText(`+${span * 100}`, w - padR + 8, Y(truth + span) + 6);
    ctx.fillText(`−${span * 100}`, w - padR + 8, Y(truth - span) - 6);
    nEl.textContent = data.checkpoints[n].toLocaleString('en-US');
  };

  resize();
  new ResizeObserver(() => (resize(), draw())).observe(canvas);
  draw();
  if (reduced) return;

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (shown < samples - 1) shown = Math.min(samples - 1, shown + dt * (samples / 4));
    else if ((hold += dt) > 2) {
      hold = 0;
      shown = 0;
      data = convergencePaths(hand, [], p.paths, p.trialsPerPath, samples, mulberry32(++seed));
    }
    draw();
  };
  onVisible(el, (v) => {
    cancelAnimationFrame(raf);
    last = 0;
    if (v) raf = requestAnimationFrame(tick);
  });
}
