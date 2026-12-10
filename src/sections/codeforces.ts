/**
 * Codeforces panel: fetches rating + history from the public API and draws the
 * history like a price chart. Order of preference:
 *   1. fresh browser cache (< 6 h)   2. live API   3. stale cache
 *   4. static snapshot in content.ts  5. (dev only) a clearly-labelled demo series
 */
import { competitive, isPlaceholder, type RatingPoint } from '../content';
import { mulberry32 } from '../lib/equity';
import { esc } from './render';

interface CfData {
  handle: string;
  rating: number;
  maxRating: number;
  rank: string;
  history: RatingPoint[];
  fetchedAt: number;
}
type Source = 'live' | 'cache' | 'stale' | 'snapshot' | 'demo' | 'none';

const TTL = 6 * 60 * 60 * 1000;
const RANKS: [number, string][] = [
  [0, 'Newbie'],
  [1200, 'Pupil'],
  [1400, 'Specialist'],
  [1600, 'Expert'],
  [1900, 'Candidate Master'],
  [2100, 'Master'],
  [2300, 'International Master'],
  [2400, 'Grandmaster'],
  [2600, 'International GM'],
  [3000, 'Legendary GM'],
];
const rankFor = (r: number) => [...RANKS].reverse().find(([t]) => r >= t)?.[1] ?? 'Unrated';
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

async function fetchJson<T>(url: string, ms = 6000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.status !== 'OK') throw new Error(json.comment ?? 'Codeforces API error');
    return json.result as T;
  } finally {
    clearTimeout(t);
  }
}

function readCache(key: string): CfData | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as CfData) : null;
  } catch {
    return null;
  }
}

async function load(): Promise<{ data: CfData | null; source: Source }> {
  const handle = competitive.codeforcesHandle;
  if (isPlaceholder(handle)) {
    return import.meta.env.DEV ? { data: demoData(), source: 'demo' } : { data: null, source: 'none' };
  }
  const key = `cf-cache-v1:${handle.toLowerCase()}`;
  const cached = readCache(key);
  if (cached && Date.now() - cached.fetchedAt < TTL) return { data: cached, source: 'cache' };
  try {
    const enc = encodeURIComponent(handle);
    const [info, hist] = await Promise.all([
      fetchJson<{ handle: string; rating?: number; maxRating?: number; rank?: string }[]>(
        `https://codeforces.com/api/user.info?handles=${enc}`,
      ),
      fetchJson<{ contestName: string; ratingUpdateTimeSeconds: number; oldRating: number; newRating: number }[]>(
        `https://codeforces.com/api/user.rating?handle=${enc}`,
      ),
    ]);
    const u = info[0];
    const data: CfData = {
      handle: u.handle,
      rating: u.rating ?? 0,
      maxRating: u.maxRating ?? 0,
      rank: u.rank ? titleCase(u.rank) : 'Unrated',
      history: hist.map((h) => ({
        contest: h.contestName,
        time: h.ratingUpdateTimeSeconds,
        rating: h.newRating,
        delta: h.newRating - h.oldRating,
      })),
      fetchedAt: Date.now(),
    };
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      /* storage full or blocked */
    }
    return { data, source: 'live' };
  } catch (e) {
    console.warn('[codeforces] API unavailable, using fallback', e);
    if (cached) return { data: cached, source: 'stale' };
    const f = competitive.fallback;
    if (f.history.length) {
      return {
        data: { handle, rating: f.rating, maxRating: f.maxRating, rank: f.rank || rankFor(f.rating), history: f.history, fetchedAt: 0 },
        source: 'snapshot',
      };
    }
    return { data: null, source: 'none' };
  }
}

/** Dev-only placeholder series so the chart can be styled before a handle is set. */
function demoData(): CfData {
  const rng = mulberry32(3);
  let r = 1400;
  let t = Date.UTC(2024, 1, 1) / 1000;
  const history: RatingPoint[] = [];
  for (let i = 0; i < 38; i++) {
    const delta = Math.round((rng() - 0.42) * 120);
    r += delta;
    t += 86400 * (6 + Math.floor(rng() * 14));
    history.push({ contest: `Demo Round #${900 + i}`, time: t, rating: r, delta });
  }
  return {
    handle: 'demo',
    rating: r,
    maxRating: Math.max(...history.map((h) => h.rating)),
    rank: rankFor(r),
    history,
    fetchedAt: Date.now(),
  };
}

/* ── Rendering ──────────────────────────────────────────────────────────── */

export async function initCodeforces({ reduced }: { reduced: boolean }) {
  const root = document.querySelector<HTMLElement>('[data-cf]');
  if (!root) return;
  const statusText = root.querySelector<HTMLElement>('[data-cf-status-text]')!;
  const status = root.querySelector<HTMLElement>('[data-cf-status]')!;
  const handleEl = root.querySelector<HTMLElement>('[data-cf-handle]')!;
  statusText.textContent = 'Connecting…';

  const { data, source } = await load();
  status.dataset.source = source;
  const age = data?.fetchedAt ? Math.round((Date.now() - data.fetchedAt) / 60000) : 0;
  statusText.textContent = {
    live: 'Live · Codeforces API',
    cache: `Cached · ${age < 60 ? `${age} min` : `${Math.round(age / 60)} h`} ago`,
    stale: 'Offline · last cached data',
    snapshot: 'Offline · static snapshot',
    demo: 'Demo data · set codeforcesHandle in content.ts',
    none: 'Rating feed unavailable',
  }[source];

  if (!data) {
    root.classList.add('is-empty');
    return;
  }
  handleEl.textContent = `codeforces.com/profile/${data.handle}`;
  const h = data.history;
  const last = h[h.length - 1];
  const best = h.reduce((m, x) => Math.max(m, x.delta), -Infinity);
  const fmtDelta = (d: number) => (d > 0 ? `+${d}` : String(d));
  const set = (k: string, v: string, accent = false) => {
    const el = root.querySelector<HTMLElement>(`[data-cf-stat="${k}"]`)!;
    el.textContent = v;
    el.classList.toggle('accent', accent);
  };
  set('rating', String(data.rating || '--'), true);
  set('max', String(data.maxRating || '--'));
  set('rank', data.rank);
  set('contests', String(h.length));
  set('last', last ? fmtDelta(last.delta) : '--', !!last && last.delta > 0);
  set('best', h.length ? fmtDelta(best) : '--');

  const table = root.querySelector<HTMLTableElement>('[data-cf-table]')!;
  table.insertAdjacentHTML(
    'beforeend',
    `<thead><tr><th>Contest</th><th>Date</th><th>Rating</th><th>Change</th></tr></thead><tbody>${h
      .slice(-60)
      .map(
        (x) =>
          `<tr><td>${esc(x.contest)}</td><td>${new Date(x.time * 1000).toISOString().slice(0, 10)}</td><td>${x.rating}</td><td>${fmtDelta(x.delta)}</td></tr>`,
      )
      .join('')}</tbody>`,
  );

  if (h.length) drawChart(root, h, reduced);
}

function drawChart(root: HTMLElement, h: RatingPoint[], reduced: boolean) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-cf-chart]')!;
  const tip = root.querySelector<HTMLElement>('[data-cf-tip]')!;
  const ctx = canvas.getContext('2d')!;
  const cs = getComputedStyle(document.documentElement);
  const fg = cs.getPropertyValue('--fg').trim() || '#ecebe6';
  const muted = cs.getPropertyValue('--muted').trim() || '#8b8d93';
  const accent = cs.getPropertyValue('--accent').trim() || '#46e08a';
  const bg = cs.getPropertyValue('--bg').trim() || '#07080a';
  const mono = '"JetBrains Mono", ui-monospace, monospace';

  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    `Codeforces rating history: ${h.length} contests, from ${h[0].rating} to ${h[h.length - 1].rating}. Use left and right arrow keys to step through contests.`,
  );

  let w = 0, ht = 0, dpr = 1;
  let progress = reduced ? 1 : 0;
  let hover = -1;

  const lo = Math.floor((Math.min(...h.map((x) => x.rating)) - 80) / 100) * 100;
  const hi = Math.ceil((Math.max(...h.map((x) => x.rating)) + 80) / 100) * 100;
  const t0 = h[0].time;
  const t1 = h.length > 1 ? h[h.length - 1].time : t0 + 1;
  const pad = { l: 12, r: 64, t: 18, b: 28 };
  const X = (t: number) => pad.l + ((t - t0) / (t1 - t0)) * (w - pad.l - pad.r);
  const Y = (r: number) => pad.t + (1 - (r - lo) / (hi - lo)) * (ht - pad.t - pad.b);

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    ht = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(ht * dpr);
    draw();
  };

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, ht);
    ctx.font = `10px ${mono}`;
    ctx.textBaseline = 'middle';

    // Horizontal grid + right-hand price axis.
    const step = hi - lo > 1000 ? 200 : 100;
    for (let r = lo; r <= hi; r += step) {
      ctx.strokeStyle = 'rgba(236,235,230,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, Math.round(Y(r)) + 0.5);
      ctx.lineTo(w - pad.r, Math.round(Y(r)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.textAlign = 'left';
      ctx.fillText(String(r), w - pad.r + 10, Y(r));
    }
    // Rank thresholds, dashed.
    ctx.setLineDash([2, 4]);
    for (const [t, name] of RANKS) {
      if (t <= lo || t >= hi) continue;
      ctx.strokeStyle = 'rgba(236,235,230,0.18)';
      ctx.beginPath();
      ctx.moveTo(pad.l, Math.round(Y(t)) + 0.5);
      ctx.lineTo(w - pad.r, Math.round(Y(t)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.textAlign = 'left';
      ctx.fillText(name.toUpperCase(), pad.l + 4, Y(t) - 8);
    }
    ctx.setLineDash([]);

    // Time axis: one label per year (or the first/last dates if short).
    ctx.fillStyle = muted;
    ctx.textAlign = 'center';
    const y0 = new Date(t0 * 1000).getUTCFullYear();
    const y1 = new Date(t1 * 1000).getUTCFullYear();
    if (y1 > y0) {
      for (let y = y0 + 1; y <= y1; y++) {
        const x = X(Date.UTC(y, 0, 1) / 1000);
        ctx.fillText(String(y), x, ht - 10);
        ctx.fillRect(Math.round(x), ht - pad.b, 1, 4);
      }
    } else {
      ctx.fillText(new Date(t0 * 1000).toISOString().slice(0, 7), X(t0) + 24, ht - 10);
    }

    // Price line, revealed left → right by `progress`.
    const n = Math.max(1, Math.ceil(progress * h.length));
    const pts = h.slice(0, n);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, pad.l + progress * (w - pad.l - pad.r) + 1, ht);
    ctx.clip();
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.time), Y(p.rating)) : ctx.moveTo(X(p.time), Y(p.rating))));
    ctx.lineTo(X(pts[pts.length - 1].time), ht - pad.b);
    ctx.lineTo(X(pts[0].time), ht - pad.b);
    ctx.closePath();
    ctx.fillStyle = 'rgba(236,235,230,0.035)';
    ctx.fill();
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.time), Y(p.rating)) : ctx.moveTo(X(p.time), Y(p.rating))));
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Last-price tag on the axis.
    if (progress >= 1) {
      const lastP = h[h.length - 1];
      const y = Y(lastP.rating);
      ctx.setLineDash([1, 3]);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(X(lastP.time), y);
      ctx.lineTo(w - pad.r, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      ctx.fillRect(w - pad.r + 4, y - 9, pad.r - 6, 18);
      ctx.fillStyle = bg;
      ctx.textAlign = 'left';
      ctx.font = `500 11px ${mono}`;
      ctx.fillText(String(lastP.rating), w - pad.r + 10, y + 0.5);
      ctx.beginPath();
      ctx.arc(X(lastP.time), y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crosshair.
    if (hover >= 0 && progress >= 1) {
      const p = h[hover];
      const x = X(p.time), y = Y(p.rating);
      ctx.strokeStyle = 'rgba(236,235,230,0.35)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, pad.t);
      ctx.lineTo(Math.round(x) + 0.5, ht - pad.b);
      ctx.moveTo(pad.l, Math.round(y) + 0.5);
      ctx.lineTo(w - pad.r, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const showTip = (i: number) => {
    hover = i;
    draw();
    if (i < 0) {
      tip.hidden = true;
      return;
    }
    const p = h[i];
    const d = p.delta > 0 ? `+${p.delta}` : String(p.delta);
    tip.innerHTML = `<span class="dim">${new Date(p.time * 1000).toISOString().slice(0, 10)}</span><span>${esc(
      p.contest,
    )}</span><span><b>${p.rating}</b> <span class="${p.delta > 0 ? 'accent' : 'dim'}">${d}</span></span>`;
    tip.hidden = false;
    const x = X(p.time);
    tip.style.left = `${Math.min(Math.max(x, 120), w - 140)}px`;
    tip.style.top = `${Y(p.rating)}px`;
  };

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let best = 0;
    let bd = Infinity;
    h.forEach((p, i) => {
      const d = Math.abs(X(p.time) - mx);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    showTip(best);
  });
  canvas.addEventListener('pointerleave', () => showTip(-1));
  canvas.addEventListener('blur', () => showTip(-1));
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = hover < 0 ? h.length - 1 : hover + (e.key === 'ArrowRight' ? 1 : -1);
    showTip(Math.max(0, Math.min(h.length - 1, next)));
  });

  new ResizeObserver(resize).observe(canvas);
  resize();

  if (!reduced) {
    // Draw the line in once, the first time the chart is on screen.
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 1400);
        progress = 1 - Math.pow(1 - t, 3);
        draw();
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.3 });
    io.observe(canvas);
  }
}
