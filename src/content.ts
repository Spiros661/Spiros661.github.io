/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ALL SITE COPY LIVES HERE.
 *  The whole site is one screen: seven cards on a table. Each card opens a
 *  panel with the details below. Edit text freely: no animation code depends
 *  on the wording.
 *
 *  Any URL left as "[PLACEHOLDER]" is hidden (or shown as "coming soon"),
 *  and in `npm run dev` it logs a console warning.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const PLACEHOLDER = '[PLACEHOLDER]';
export const isPlaceholder = (v: string | null | undefined): boolean => !v || v.includes('[PLACEHOLDER');

/* ── Site-wide ──────────────────────────────────────────────────────────── */

export const site = {
  name: 'Spiridon Spiliopoulos',
  initials: 'SS',
  domain: 'spiros.me',
  url: 'https://spiros.me',
  title: 'Spiridon Spiliopoulos | Computer Science, AI & ML',
  description:
    'Computer Science (Honours) student at Adelaide University, majoring in AI & Machine Learning. Competitive programmer.',
  /** The ONE accent colour. Used only for highlights and key numbers. */
  accent: '#46e08a',
  background: '#07080a',
  /** The quiet © link in the footer (kept from the previous site). Set to '' to remove. */
  quietLink: 'https://dash.spiros.me',
};

export const links = {
  githubHandle: 'Spiros661',
  github: 'https://github.com/Spiros661',
  /** e.g. 'https://www.linkedin.com/in/your-handle' */
  linkedin: PLACEHOLDER,
  /** plain address, no mailto: */
  email: 'hello@spiros.me',
  /**
   * Put resume.pdf in the repo root (next to index.html), then set this to '/resume.pdf'.
   * The source is resume/resume.tex.
   */
  resume: PLACEHOLDER,
  codeforces: 'https://codeforces.com/profile/Spiros',
  atcoder: 'https://atcoder.jp/users/Spiro',
};

/* ── The table ──────────────────────────────────────────────────────────── */

export const table = {
  kicker: 'Computer Science · AI & ML · Adelaide',
  name: 'Spiridon Spiliopoulos',
  oneLiner: 'Competitive programmer. I write fast, efficient algorithms and build the tools around them.',
  hint: 'Pick a card',
  /** Shown once the flop is face up: A♣ K♣ + Q♣ J♣ 10♣. */
  handLabel: 'Royal flush',
  redealLabel: 'Deal again',
  soundOnLabel: 'Sound on',
  soundOffLabel: 'Sound off',
  closeLabel: 'Close',
};

/* ── The seven cards ────────────────────────────────────────────────────── */

/** Building blocks for a card's detail panel, rendered top to bottom. */
export type Block =
  | { type: 'text'; paragraphs: string[] }
  | { type: 'facts'; items: { label: string; value: string }[] }
  | { type: 'list'; title?: string; items: { title: string; meta?: string; text?: string; url?: string }[] }
  | { type: 'tags'; groups: { label: string; items: string[] }[] }
  | { type: 'links'; items: { label: string; url: string; note?: string; primary?: boolean }[] }
  /** Live Codeforces rating, rank and max rating. */
  | { type: 'codeforces'; handle: string }
  /** Live local time. */
  | { type: 'clock'; label: string; timeZone: string };

export interface TableCard {
  id: string;
  /** Rank + suit: 2-9, T, J, Q, K, A + s/h/d/c. */
  code: string;
  /** Small line on the card face and the panel eyebrow. */
  street: string;
  /** Big title on the card face. */
  face: string;
  title: string;
  lead: string;
  blocks: Block[];
}

/**
 * Deal order: the first two are your hand (dealt face up, on the left),
 * the next five are the board (flop ×3, turn, river).
 */
export const cards: TableCard[] = [
  {
    id: 'about',
    code: 'Ac',
    street: 'Hand',
    face: 'About me',
    title: 'Spiridon Spiliopoulos',
    lead: 'Computer Science (Honours) student at Adelaide University, majoring in AI & Machine Learning.',
    blocks: [
      {
        type: 'text',
        paragraphs: [
          'I like problems where the answer is a distribution, not a single number: simulation, probability, and making code fast enough that the distribution is cheap to compute.',
          'Most of my practice is competitive programming, which is where the speed comes from.',
        ],
      },
      {
        type: 'facts',
        items: [
          { label: 'Based in', value: 'Adelaide, South Australia' },
          { label: 'Studying', value: 'Computer Science (Honours), AI & ML' },
          { label: 'Into', value: 'Algorithms, probability, simulation' },
        ],
      },
      {
        type: 'links',
        items: [
          { label: 'GitHub', note: links.githubHandle, url: links.github },
          { label: 'Email', note: links.email, url: `mailto:${links.email}` },
          { label: 'LinkedIn', url: links.linkedin },
        ],
      },
    ],
  },
  {
    id: 'resume',
    code: 'Kc',
    street: 'Hand',
    face: 'Resume',
    title: 'Resume',
    lead: 'One page: education, competitive programming, projects and skills.',
    blocks: [
      { type: 'links', items: [{ label: 'Open resume', note: 'PDF', url: links.resume, primary: true }] },
      {
        type: 'facts',
        items: [
          { label: 'Degree', value: 'Bachelor of Computer Science (Honours)' },
          { label: 'Major', value: 'Artificial Intelligence & Machine Learning' },
          { label: 'Graduating', value: '2029' },
          { label: 'Languages', value: 'C++, Python' },
        ],
      },
    ],
  },
  {
    id: 'cp',
    code: 'Qc',
    street: 'Flop',
    face: 'Competitive programming',
    title: 'Competitive programming',
    lead: 'Contests on Codeforces and AtCoder. The numbers below are live from the Codeforces API.',
    blocks: [
      { type: 'codeforces', handle: 'Spiros' },
      {
        type: 'links',
        items: [
          { label: 'Codeforces', note: 'Spiros', url: links.codeforces, primary: true },
          { label: 'AtCoder', note: 'Spiro', url: links.atcoder },
        ],
      },
    ],
  },
  {
    id: 'projects',
    code: 'Jc',
    street: 'Flop',
    face: 'Projects',
    title: 'Projects',
    lead: "What I'm building. Everything is on GitHub.",
    blocks: [
      {
        type: 'list',
        items: [
          {
            title: 'Poker Equity Engine',
            meta: 'C++ · in progress',
            text: "A fast Texas Hold'em hand evaluator and equity calculator.",
          },
        ],
      },
      { type: 'links', items: [{ label: 'GitHub', note: links.githubHandle, url: links.github, primary: true }] },
    ],
  },
  {
    id: 'education',
    code: 'Tc',
    street: 'Flop',
    face: 'Education',
    title: 'Education',
    lead: 'Adelaide University',
    blocks: [
      {
        type: 'facts',
        items: [
          { label: 'Degree', value: 'Bachelor of Computer Science (Honours)' },
          { label: 'Major', value: 'Artificial Intelligence & Machine Learning' },
          { label: 'Years', value: '2026 – 2029' },
          { label: 'Location', value: 'Adelaide, South Australia' },
          { label: 'Coursework', value: 'Object Oriented Programming, Mathematics, Statistics' },
        ],
      },
    ],
  },
  {
    id: 'skills',
    code: '7d',
    street: 'Turn',
    face: 'Skills',
    title: 'Skills',
    lead: 'What I work with day to day.',
    blocks: [
      {
        type: 'tags',
        groups: [
          { label: 'Languages', items: ['C++', 'Python'] },
          { label: 'Tools', items: ['Git', 'CMake', 'Linux', 'VS Code'] },
          { label: 'Concepts', items: ['Data structures & algorithms', 'Probability', 'Performance optimisation'] },
        ],
      },
    ],
  },
  {
    id: 'contact',
    code: '2s',
    street: 'River',
    face: 'Contact',
    title: 'Contact',
    lead: 'Always happy to talk about algorithms, probability or making code fast. Email is the fastest way to reach me.',
    blocks: [
      {
        type: 'links',
        items: [
          { label: 'Email', note: links.email, url: `mailto:${links.email}`, primary: true },
          { label: 'GitHub', note: links.githubHandle, url: links.github },
          { label: 'LinkedIn', url: links.linkedin },
        ],
      },
      { type: 'clock', label: 'Adelaide', timeZone: 'Australia/Adelaide' },
    ],
  },
];
