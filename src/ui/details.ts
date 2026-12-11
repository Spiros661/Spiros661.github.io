/**
 * The details panel's markup for one card, built from the blocks in content.ts,
 * plus the live bits (Codeforces numbers, local clock) wired up after render.
 */
import { isPlaceholder, type Block, type TableCard } from '../content';
import { cardLabel, cardName, isRed, parseCard } from '../lib/cards';
import { startClock } from '../lib/clock';
import { fetchCodeforces } from '../lib/codeforces';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** "A♣" with the suit coloured, plus a screen-reader name. */
export function pip(code: string) {
  const c = parseCard(code);
  return `<span class="pip${isRed(c) ? ' is-red' : ''}" title="${cardName(c)}"><span aria-hidden="true">${cardLabel(c)}</span><span class="sr-only">${cardName(c)}</span></span>`;
}

const isExternal = (url: string) => /^https?:/.test(url);

function block(b: Block): string {
  switch (b.type) {
    case 'text':
      return `<div class="d-text">${b.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;

    case 'facts':
      return `<dl class="d-facts">${b.items
        .map((f) => `<div><dt class="mono">${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`)
        .join('')}</dl>`;

    case 'list':
      return `${b.title ? `<h3 class="d-sub mono">${esc(b.title)}</h3>` : ''}<ul class="d-list">${b.items
        .map((it) => {
          const head = `<span class="d-list__title">${esc(it.title)}</span>${it.meta ? `<span class="d-list__meta mono">${esc(it.meta)}</span>` : ''}`;
          const inner = `<div class="d-list__head">${head}</div>${it.text ? `<p>${esc(it.text)}</p>` : ''}`;
          return it.url && !isPlaceholder(it.url)
            ? `<li><a class="d-list__item is-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${inner}</a></li>`
            : `<li><div class="d-list__item">${inner}</div></li>`;
        })
        .join('')}</ul>`;

    case 'tags':
      return `<div class="d-tags">${b.groups
        .map(
          (g) =>
            `<div class="d-tags__group"><h3 class="d-sub mono">${esc(g.label)}</h3><ul>${g.items
              .map((t) => `<li>${esc(t)}</li>`)
              .join('')}</ul></div>`,
        )
        .join('')}</div>`;

    case 'links': {
      const items = b.items
        .map((l) => {
          if (isPlaceholder(l.url)) {
            // A primary link that isn't ready yet still shows, so the card isn't empty.
            return l.primary
              ? `<span class="btn btn--primary is-disabled" aria-disabled="true">${esc(l.label)}<span class="btn__note mono">coming soon</span></span>`
              : '';
          }
          const ext = isExternal(l.url) ? ' target="_blank" rel="noopener noreferrer"' : '';
          const arrow = isExternal(l.url) || l.url.endsWith('.pdf') ? '↗' : '→';
          return `<a class="btn${l.primary ? ' btn--primary' : ''}" href="${esc(l.url)}"${ext}>${esc(l.label)}${
            l.note ? `<span class="btn__note mono">${esc(l.note)}</span>` : ''
          }<span class="btn__arrow" aria-hidden="true">${arrow}</span></a>`;
        })
        .join('');
      return items ? `<div class="d-links">${items}</div>` : '';
    }

    case 'codeforces':
      return `<div class="d-stats" data-cf="${esc(b.handle)}" aria-live="polite">
        <div><span class="d-stats__label mono">Rating</span><span class="d-stats__value accent" data-cf-rating>…</span></div>
        <div><span class="d-stats__label mono">Rank</span><span class="d-stats__value d-stats__value--sm" data-cf-rank>…</span></div>
        <div><span class="d-stats__label mono">Max rating</span><span class="d-stats__value" data-cf-max>…</span></div>
      </div>`;

    case 'clock':
      return `<p class="d-clock mono"><span class="dim">${esc(b.label)}</span> <time data-clock data-tz-name="${esc(
        b.timeZone,
      )}">--:--:--</time> <span class="dim" data-clock-tz></span></p>`;
  }
}

export function renderDetails(card: TableCard): string {
  return `
    <p class="d-eyebrow mono"><span>${esc(card.street)}</span></p>
    <h2 class="d-title" id="panel-title" tabindex="-1">${esc(card.title)}</h2>
    <p class="d-lead">${esc(card.lead)}</p>
    <div class="d-blocks">${card.blocks.map(block).join('')}</div>`;
}

/** Start the live parts of freshly rendered details. */
export function hydrateDetails(root: HTMLElement) {
  const clock = root.querySelector<HTMLTimeElement>('[data-clock]');
  if (clock) startClock(clock, root.querySelector('[data-clock-tz]'), clock.dataset.tzName!);

  const cf = root.querySelector<HTMLElement>('[data-cf]');
  if (cf) {
    const set = (sel: string, v: string) => {
      const el = cf.querySelector(sel);
      if (el) el.textContent = v;
    };
    fetchCodeforces(cf.dataset.cf!)
      .then((i) => {
        set('[data-cf-rating]', i.rating != null ? String(i.rating) : 'Unrated');
        set('[data-cf-rank]', i.rank ? i.rank.replace(/\b\w/g, (m) => m.toUpperCase()) : '—');
        set('[data-cf-max]', i.maxRating != null ? String(i.maxRating) : '—');
      })
      .catch(() => {
        set('[data-cf-rating]', '—');
        set('[data-cf-rank]', 'Unavailable');
        set('[data-cf-max]', '—');
      });
  }
}
