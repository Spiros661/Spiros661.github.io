/**
 * Renders every section's markup from src/content.ts.
 * Pure string templates: no framework needed for a page this size.
 */
import * as C from '../content';
import { SUIT_GLYPH, cardLabel, cardName, isRed, parseCard, rankLabel } from '../lib/equity';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const $ = (sel: string) => document.querySelector<HTMLElement>(sel)!;

/** A link that degrades to plain text while its URL is still a placeholder. */
function link(href: string, label: string, opts: { external?: boolean; cls?: string; aria?: string } = {}) {
  const cls = `link ${opts.cls ?? ''}`.trim();
  if (C.isPlaceholder(href)) return `<span class="${cls} is-placeholder" data-placeholder>${label}</span>`;
  const ext = opts.external ? ' target="_blank" rel="noopener noreferrer"' : '';
  const aria = opts.aria ? ` aria-label="${esc(opts.aria)}"` : '';
  const arrow = opts.external ? '<span class="arrow" aria-hidden="true">↗</span>' : '';
  return `<a class="${cls}" href="${esc(href)}"${ext}${aria}>${label}${arrow}</a>`;
}

/** Card codes → "A♠ K♠" with red suits coloured and a screen-reader name. */
export function cardsHtml(codes: string[]): string {
  return codes
    .map((s) => {
      const c = parseCard(s);
      return `<span class="pcard${isRed(c) ? ' red' : ''}" title="${cardName(c)}"><span aria-hidden="true">${cardLabel(
        c,
      )}</span><span class="sr-only">${cardName(c)}</span></span>`;
    })
    .join(' ');
}

const sectionLabel = (n: number, label: string) =>
  `<p class="section-label mono"><span class="num">${String(n).padStart(2, '0')}</span><span class="rule" aria-hidden="true"></span>${esc(
    label,
  )}</p>`;

function header() {
  return `
  <div class="wrap header__inner">
    <a class="brand mono" href="#top" aria-label="${esc(C.site.name)}, back to top">${esc(C.site.initials)}<span class="brand__dot" aria-hidden="true"></span></a>
    <nav aria-label="Primary">
      <ul class="nav mono">
        ${C.nav.map((n) => `<li><a href="${n.href}">${esc(n.label)}</a></li>`).join('')}
        <li><button type="button" class="sound-toggle" data-sound aria-pressed="true" aria-label="${esc(C.hero.soundOnLabel)}" title="${esc(
          C.hero.soundOnLabel,
        )}"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor"/><path class="sound-on" d="M13 7.2a4 4 0 0 1 0 5.6M15.2 5a7 7 0 0 1 0 10" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/><path class="sound-off" d="M13 7.5l5 5M18 7.5l-5 5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button></li>
      </ul>
    </nav>
  </div>`;
}

function heroOverlay() {
  const h = C.hero;
  const board = h.deal.board;
  return `
  <div class="ov ov--title" data-ov="title">
    <p class="kicker mono">${esc(h.kicker)}</p>
    <h1 id="hero-name" class="hero__name">${esc(h.name)}</h1>
    <p class="hero__line">${esc(h.oneLiner)}</p>
  </div>
  <p class="ov ov--hint mono" data-ov="hint" aria-hidden="true"><span>${esc(h.scrollHint)}</span><span class="hint__line"></span></p>

  <div class="ov ov--board panel" data-ov="board" role="group" aria-labelledby="board-title">
    <div class="panel__head mono"><span id="board-title">${esc(h.boardTitle)}</span><span class="board__hand" data-board-hand>${cardsHtml(
      [...h.deal.hole, ...board.slice(0, 3)],
    )} · ${esc(h.handLabel)}</span></div>
    <p class="board__hint" data-board-hint>${esc(h.boardHint)}</p>
    <div class="board__buttons board__hole mono">
      ${h.deal.hole
        .map((code, i) => {
          const l = h.holeLinks[i];
          if (!l) return '';
          return `<a class="board__btn" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(
            `${cardName(parseCard(code))}: ${l.label} profile (opens in a new tab)`,
          )}"><span class="board__street">${esc(h.holeStreet)}</span>${cardsHtml([code])}<span class="board__name">${esc(
            l.label,
          )} <span class="dim">/${esc(l.detail)}</span> <span class="arrow" aria-hidden="true">↗</span></span></a>`;
        })
        .join('')}
    </div>
    <div class="board__buttons mono">
      ${board
        .map((code, i) => {
          const p = C.projects[i];
          if (!p) return '';
          return `<button type="button" class="board__btn" data-flip="${i}" aria-pressed="false" aria-label="${esc(
            `${h.boardStreets[i] ?? ''} ${cardName(parseCard(code))}: ${C.shown(p.title)}`,
          )}"><span class="board__street">${esc(h.boardStreets[i] ?? '')}</span>${cardsHtml([code])}<span class="board__name">${esc(
            C.shown(p.title),
          )}</span></button>`;
        })
        .join('')}
    </div>
    <div class="board__reveal" data-reveal aria-live="polite"></div>
    <p class="board__foot mono"><button type="button" class="link board__redeal" data-redeal>${esc(
      h.redealLabel,
    )} <span class="arrow" aria-hidden="true">↻</span></button></p>
  </div>

  <div class="ov ov--sim panel" data-ov="sim" role="group" aria-label="${esc(h.simTitle)}">
    <div class="panel__head mono"><span>${esc(h.simTitle)}</span></div>
    <dl class="sim__stats mono">
      <div><dt>Paths</dt><dd data-sim-paths>--</dd></div>
      <div><dt>Trials / path</dt><dd data-sim-n>--</dd></div>
      <div><dt>Converges to</dt><dd class="accent" data-sim-truth>--.-%</dd></div>
      <div><dt>Std. error</dt><dd data-sim-se>±--</dd></div>
    </dl>
    <p class="sim__caption">${esc(h.simCaption)}</p>
  </div>

  <p class="ov ov--floor mono" data-ov="floor" aria-hidden="true">${esc(h.floorCaption)} <span aria-hidden="true">↓</span></p>`;
}

function intro() {
  const l = C.links;
  return `
  <div class="wrap split">
    ${sectionLabel(1, C.intro.label)}
    <div>
      <div>
        <h2 id="about-title" class="intro__pitch reveal">${esc(C.intro.pitch)}</h2>
        <div class="intro__body reveal">${C.intro.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        <ul class="link-row mono reveal">
          <li>${link(l.github, `GitHub <span class="dim">/${esc(l.githubHandle)}</span>`, { external: true, aria: `GitHub profile ${l.githubHandle}` })}</li>
          <li>${link(l.linkedin, 'LinkedIn', { external: true })}</li>
          <li>${link(C.isPlaceholder(l.email) ? l.email : `mailto:${l.email}`, 'Email')}</li>
          <li>${link(l.resume, 'Résumé <span class="dim">PDF</span>', { external: true, aria: 'Résumé (PDF)' })}</li>
        </ul>
      </div>
    </div>
  </div>`;
}

/** A small HTML playing card that matches the 3D card faces. */
function miniCard(code: string) {
  const c = parseCard(code);
  return `<span class="mini-card${isRed(c) ? ' is-red' : ''}" aria-hidden="true"><span class="mini-card__r">${rankLabel(
    c,
  )}</span><span class="mini-card__s">${SUIT_GLYPH[c & 3]}</span></span>`;
}

function projectCard(p: C.Project, i: number, street: string, card: string | undefined) {
  const s = C.projectsSection;
  const title = C.shown(p.title);
  const src = C.isPlaceholder(p.repo)
    ? ''
    : link(p.repo, esc(s.repoLabel), { external: true, aria: `${title} source on GitHub`, cls: 'project__src' });
  const tags = p.tags.filter((t) => !C.isPlaceholder(t));
  return `
  <li class="project reveal" id="project-${p.id}">
    <div class="project__preview" data-preview="${i}"></div>
    <div class="project__body">
      <div class="project__head">
        ${card ? miniCard(card) : ''}
        <div class="project__heading">
          <p class="project__street mono"><span class="dim">${esc(street)}${card ? ` · ${cardsHtml([card])}` : ''}</span>${src}</p>
          <h3 class="project__title">${esc(title)}</h3>
        </div>
      </div>
      <p class="project__desc">${esc(C.shown(p.description, C.comingSoon))}</p>
      ${tags.length ? `<ul class="tags mono" aria-label="Technologies">${tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    </div>
  </li>`;
}

function streetGroup(key: string, name: string, idx: number[], note = '') {
  if (!idx.length) return '';
  const board = C.hero.deal.board;
  const cards = idx.map((i) => board[i]).filter(Boolean);
  return `
  <div class="street street--${key}">
    <h3 class="street__head mono">
      <span class="street__name">${esc(name)}</span>
      ${cards.length ? `<span class="street__cards">${cardsHtml(cards)}</span>` : ''}
      <span class="street__rule" aria-hidden="true"></span>
      ${note ? `<span class="dim">${esc(note)}</span>` : ''}
    </h3>
    <ol class="project-grid project-grid--${idx.length >= 3 ? 3 : 1}">
      ${idx.map((i) => projectCard(C.projects[i], i, name, board[i])).join('')}
    </ol>
  </div>`;
}

function projects() {
  const s = C.projectsSection;
  const all = C.projects.map((_, i) => i);
  return `
  <div class="wrap">
    <header class="section-head split">
      ${sectionLabel(2, s.label)}
      <div>
        <h2 id="projects-title" class="section-title reveal">${esc(s.heading)}</h2>
        <p class="section-blurb reveal">${esc(s.blurb)}</p>
      </div>
    </header>
    ${streetGroup('flop', s.streets.flop, all.slice(0, 3), s.flopNote)}
    <div class="street-pair">
      ${streetGroup('turn', s.streets.turn, all.slice(3, 4))}
      ${streetGroup('river', s.streets.river, all.slice(4, 5))}
    </div>
    ${streetGroup('more', s.streets.more, all.slice(5))}
  </div>`;
}

function competitive() {
  const c = C.competitive;
  const stat = (key: string, label: string) =>
    `<div><dt>${label}</dt><dd data-cf-stat="${key}">--</dd></div>`;
  return `
  <div class="wrap">
    <header class="section-head split">
      ${sectionLabel(3, c.label)}
      <div>
        <h2 id="cp-title" class="section-title reveal">${esc(c.heading)}</h2>
        <p class="section-blurb reveal">${esc(c.blurb)}</p>
      </div>
    </header>
    <div class="terminal reveal" data-cf>
      <div class="terminal__bar mono">
        <span class="status" data-cf-status><span class="status__dot" aria-hidden="true"></span><span data-cf-status-text>Waiting</span></span>
        <span class="dim" data-cf-handle>codeforces.com</span>
      </div>
      <dl class="stats mono">
        ${stat('rating', 'Rating')}${stat('max', 'Max')}${stat('rank', 'Rank')}${stat('contests', 'Contests')}${stat('last', 'Last Δ')}${stat('best', 'Best Δ')}
      </dl>
      <div class="chart" data-cf-chart-wrap>
        <canvas data-cf-chart role="img" aria-label="Codeforces rating history chart"></canvas>
        <div class="chart__tip mono" data-cf-tip hidden></div>
      </div>
      <table class="sr-only" data-cf-table><caption>Codeforces rating history</caption></table>
    </div>
    <div class="platforms reveal">
      <p class="platforms__label mono">${esc(c.platformsLabel)}</p>
      <ul class="platforms__list mono">
        ${c.platforms.map((p) => `<li>${link(p.url, esc(p.name), { external: true })}</li>`).join('')}
      </ul>
    </div>
  </div>`;
}

function education() {
  const e = C.education;
  const expected = C.isPlaceholder(e.expected)
    ? `<span class="is-placeholder" data-placeholder>Expected [PLACEHOLDER]</span>`
    : esc(e.expected);
  return `
  <div class="wrap split">
    ${sectionLabel(4, e.label)}
    <div class="edu reveal">
      <h2 id="education-title" class="edu__school">${esc(e.institution)}</h2>
      <p class="edu__degree">${esc(e.degree)}</p>
      <p class="edu__major">${esc(e.major)}</p>
      <p class="edu__meta mono"><span>${expected}</span><span class="dim">${esc(e.location)}</span></p>
    </div>
  </div>`;
}

function footer() {
  const f = C.contact;
  const l = C.links;
  const email = C.isPlaceholder(l.email)
    ? `<span class="is-placeholder" data-placeholder>email [PLACEHOLDER]</span>`
    : `<a class="footer__email-link" href="mailto:${esc(l.email)}">${esc(l.email)}</a>`;
  return `
  <div class="wrap">
    ${sectionLabel(5, f.label)}
    <h2 id="contact-title" class="footer__big reveal">${esc(f.heading)}</h2>
    <p class="footer__blurb reveal">${esc(f.blurb)}</p>
    <p class="footer__email reveal">${email}</p>
    <div class="footer__bar mono">
      <ul class="link-row">
        <li>${link(l.github, 'GitHub', { external: true })}</li>
        <li>${link(l.linkedin, 'LinkedIn', { external: true })}</li>
        <li>${link(l.resume, 'Résumé', { external: true })}</li>
      </ul>
      <p class="clock" aria-label="Local time in ${esc(f.clockLabel)}">
        <span class="dim">${esc(f.clockLabel)}</span>
        <time class="accent" data-clock>--:--:--</time>
        <span class="dim" data-clock-tz></span>
      </p>
      <p class="dim">${
        f.quietLink ? `<a class="quiet" href="${esc(f.quietLink)}" rel="nofollow">©</a>` : '©'
      } ${new Date().getFullYear()} ${esc(C.site.name)} · ${esc(f.colophon)}</p>
    </div>
  </div>`;
}

export function renderPage() {
  $('#site-header').innerHTML = header();
  $('#hero-overlay').innerHTML = heroOverlay();
  $('#about').innerHTML = intro();
  $('#projects').innerHTML = projects();
  $('#cp').innerHTML = competitive();
  $('#education').innerHTML = education();
  $('#contact').innerHTML = footer();
}

/** Dev-only: list every unfilled placeholder in content.ts. */
export function warnPlaceholders() {
  const found: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (typeof v === 'string') {
      if (v.includes('[PLACEHOLDER')) found.push(path);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  const { PLACEHOLDER: _p, isPlaceholder: _i, ...rest } = C;
  walk(rest, '');
  if (found.length) console.warn(`[content.ts] ${found.length} placeholder(s) still to fill:\n  ` + found.join('\n  '));
}
