/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ALL SITE COPY LIVES HERE.
 *  Edit text freely: no animation code depends on the wording.
 *  Search this file for "[PLACEHOLDER]" to find everything still to fill in.
 *  Any value left as a placeholder is rendered as plain (non-clickable) text,
 *  and in `npm run dev` it gets a dashed outline + a console warning.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const PLACEHOLDER = '[PLACEHOLDER]';
export const isPlaceholder = (v: string | null | undefined): boolean =>
  !v || v.includes('[PLACEHOLDER');
/** What the page shows for a value: the "[PLACEHOLDER]" marker stripped, or `fallback` if nothing is left. */
export const shown = (v: string, fallback = ''): string => v.replace(/\[PLACEHOLDER\]\s*/g, '').trim() || fallback;

/* ── Site-wide ──────────────────────────────────────────────────────────── */

export const site = {
  name: 'Spiridon Spiliopoulos',
  legalName: 'Spiridon (Spiros) Spiliopoulos',
  initials: 'SS',
  domain: 'spiros.me',
  url: 'https://spiros.me',
  title: 'Spiridon Spiliopoulos | Computer Science, AI & ML',
  description:
    'Computer Science (Honours) student at Adelaide University, majoring in AI & Machine Learning. Building fast, data-heavy tools around probability and simulation.',
  /** The ONE accent colour ("up-tick" green). Used only for highlights and key numbers. */
  accent: '#46e08a',
  background: '#07080a',
};

export const nav = [
  { label: 'Work', href: '#projects' },
  { label: 'CP', href: '#cp' },
  { label: 'Education', href: '#education' },
  { label: 'Contact', href: '#contact' },
];

export const links = {
  githubHandle: 'Spiros661',
  github: 'https://github.com/Spiros661',
  /** e.g. 'https://www.linkedin.com/in/your-handle' */
  linkedin: PLACEHOLDER,
  /** plain address, no mailto: */
  email: 'hello@spiros.me',
  /** e.g. '/resume.pdf' (drop the PDF into /public) */
  resume: PLACEHOLDER,
};

/* ── Hero (3D scene overlay) ────────────────────────────────────────────── */

export const hero = {
  kicker: 'Computer Science · AI & ML · Adelaide',
  name: 'Spiridon Spiliopoulos',
  oneLiner: 'Competitive programmer. I write fast, efficient algorithms and build the tools around them.',
  scrollHint: 'Scroll',
  /**
   * The hand that gets dealt. Cards are rank + suit: 2-9, T, J, Q, K, A + s/h/d/c.
   * The board cards are dealt face-down, then flip to show projects[i]. Click one to zoom in.
   */
  deal: {
    hole: ['Ac', 'Kc'],
    // Q♣ J♣ 10♣ with A♣ K♣ = a royal flush on the flop.
    board: ['Qc', 'Jc', 'Tc', '7d', '2s'],
  },
  boardTitle: 'The board',
  boardHint: 'Your hand is my profiles; the board is my work. Click a card to zoom in.',
  /** The two hole cards link out. Order matches deal.hole (A♣, K♣). */
  holeLinks: [
    { label: 'Codeforces', detail: 'Spiros', url: 'https://codeforces.com/profile/Spiros' },
    { label: 'GitHub', detail: 'Spiros661', url: 'https://github.com/Spiros661' },
  ],
  holeStreet: 'Hand',
  redealLabel: 'Deal again',
  soundOnLabel: 'Sound on',
  soundOffLabel: 'Sound off',
  /** Shown once the flop has turned over. */
  handLabel: 'Royal flush',
  closeLabel: 'Back to the board',
  /** Street names for the five board cards, in deal order. */
  boardStreets: ['Flop', 'Flop', 'Flop', 'Turn', 'River'],
  revealDetails: 'Details',
  simTitle: 'Monte Carlo convergence',
  simCaption:
    'Every faint path is an independent simulation. They wander early, then collapse onto the true value: the error shrinks like 1/√n.',
  floorCaption: 'Flop, turn, river: the work',
};

/* ── Intro ──────────────────────────────────────────────────────────────── */

export const intro = {
  label: 'Preflop',
  pitch: 'CS student building fast, data-heavy tools.',
  body: [
    "I'm a Computer Science (Honours) student at Adelaide University, majoring in AI & Machine Learning.",
    'I like problems where the answer is a distribution, not a single number: simulation, probability, and making code fast enough that the distribution is cheap to compute.',
  ],
  /** Solver-style 13×13 grid: every starting hand's equity vs a random hand, simulated in your browser. */
};

/* ── Projects ───────────────────────────────────────────────────────────── */

export type ProjectPreview =
  /** Empty preview area, used until a project is added. */
  | { kind: 'placeholder' }
  | {
      kind: 'equity';
      /** Two hands, head to head. */
      hands: [string[], string[]];
      /** Cards added on each street: preflop, flop, turn, river. */
      streets: string[][];
      labels: string[];
    }
  | {
      kind: 'dashboard';
      /** Path to a screenshot/loop in /public, e.g. '/previews/dashboard.webp'. */
      image: string;
      alt: string;
    }
  | {
      kind: 'declutter';
      rows: { title: string; difficulty: 'Easy' | 'Medium' | 'Hard'; status: 'solved' | 'locked' | 'todo' }[];
    }
  | {
      kind: 'convergence';
      /** Hand simulated vs a random hand; paths converge on its true equity. */
      hand: string[];
      paths: number;
      trialsPerPath: number;
    }
  | {
      kind: 'bankroll';
      strategy: string;
      winProbability: number;
      startBankroll: number;
      baseBet: number;
      rounds: number;
      paths: number;
    };

export interface Project {
  id: string;
  title: string;
  description: string;
  tags: string[];
  /** Full GitHub URL. Placeholder → falls back to your GitHub profile. */
  repo: string;
  preview: ProjectPreview;
}

export const projectsSection = {
  label: 'The board',
  heading: 'Flop, turn, river.',
  blurb:
    'Five projects, dealt in order. The flop is what I would show you first. Each one is paired with a card from the board dealt above.',
  /** Street names. Projects are dealt in array order: 3 on the flop, then turn, then river. */
  streets: { flop: 'Flop', turn: 'Turn', river: 'River', more: 'Also' },
  flopNote: 'Most important',
  repoLabel: 'Source',
};

/**
 * ORDER MATTERS: projects[0..2] = flop, [3] = turn, [4] = river (any extras go in an "Also" row).
 * Each one is paired with the matching card of hero.deal.board.
 *
 * All five are placeholders for now. To add a real project, replace one with e.g.:
 *   {
 *     id: 'my-project',
 *     title: 'My Project',
 *     description: 'One or two sentences: what it does and the most interesting problem solved.',
 *     tags: ['C++', 'CMake'],
 *     repo: 'https://github.com/Spiros661/my-project',
 *     preview: { kind: 'placeholder' },   // or 'equity' | 'bankroll' | 'declutter' | 'convergence' | 'dashboard'
 *   },
 */
const placeholderProject = (n: number): Project => ({
  id: `project-${n}`,
  title: `[PLACEHOLDER] Project ${n}`,
  description: PLACEHOLDER,
  tags: [],
  repo: PLACEHOLDER,
  preview: { kind: 'placeholder' },
});

export const projects: Project[] = [1, 2, 3, 4, 5].map(placeholderProject);

/** Shown instead of a placeholder description. */
export const comingSoon = 'Coming soon.';

/* ── Competitive programming ────────────────────────────────────────────── */

export interface RatingPoint {
  contest: string;
  /** Unix seconds */
  time: number;
  rating: number;
  delta: number;
}

export const competitive = {
  label: 'Competitive programming',
  heading: 'Rating, as a price series',
  blurb: 'Pulled live from the public Codeforces API and cached in your browser. If the API is down, the last snapshot is shown.',
  /** Your Codeforces handle, e.g. 'tourist'. */
  codeforcesHandle: 'Spiros',
  platformsLabel: 'Practice',
  /** Profile URLs; placeholders render as plain text. */
  platforms: [
    { name: 'Codeforces', url: 'https://codeforces.com/profile/Spiros' },
    { name: 'AtCoder', url: 'https://atcoder.jp/users/Spiro' },
    { name: 'LeetCode', url: PLACEHOLDER },
    { name: 'Kattis', url: PLACEHOLDER },
    { name: 'CSES', url: PLACEHOLDER },
  ],
  /**
   * Optional static snapshot used when the API AND the browser cache both fail
   * (e.g. first visit while Codeforces is down). Leave history empty to skip.
   */
  fallback: {
    rating: 0,
    maxRating: 0,
    rank: '',
    history: [] as RatingPoint[],
  },
};

/* ── Education ──────────────────────────────────────────────────────────── */

export const education = {
  label: 'Education',
  heading: 'Education',
  institution: 'Adelaide University',
  degree: 'Bachelor of Computer Science (Honours)',
  major: 'Major in Artificial Intelligence & Machine Learning',
  expected: '2026 – 2029',
  location: 'Adelaide, South Australia',
};

/* ── Contact / footer ───────────────────────────────────────────────────── */

export const contact = {
  label: 'Showdown',
  heading: "Let's talk",
  blurb: 'Always happy to talk about simulation, probability or making code fast. The fastest way to reach me is email.',
  clockLabel: 'Adelaide',
  timeZone: 'Australia/Adelaide',
  colophon: 'Built with TypeScript, Three.js and GSAP.',
  /** The quiet © link in the footer (kept from the previous site). Set to '' to remove. */
  quietLink: 'https://dash.spiros.me',
};
