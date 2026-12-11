# spiros.me

Personal portfolio for Spiros Spiliopoulos, on one screen with no scrolling. A deck fans out and seven cards are dealt in Three.js: two in your hand (About me, Resume) and five on the board (Competitive programming, Projects, Education, Skills, Contact). Click a card and it glides to the centre and flips over. The details are on its back.

**Stack:** Vite + TypeScript (vanilla) and Three.js. Deploys to GitHub Pages via GitHub Actions.

## Run it

You need Node 18 or newer (`node -v`). The commands are the same on macOS and Windows.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally
```

## Editing content

**All copy is in [`src/content.ts`](src/content.ts).** Each entry in `cards` is one card: its rank and suit (`code`), the title on its face (`face`), and the details on its back (`title`, `lead` and a list of `blocks`: text, facts, list, tags, links, live Codeforces stats, local clock). Reorder the array to re-deal: the first two are your hand, the next five are the board.

Search for `[PLACEHOLDER]` to find what's still missing. Links left as placeholders are hidden. A primary link (like **Open resume**) shows as "coming soon", and `npm run dev` lists each one in the console.

- **Resume:** put `resume.pdf` in the repo root (it's copied into the build as-is), then set `links.resume: '/resume.pdf'`. The source is `resume/resume.tex`.
- **LinkedIn:** set `links.linkedin`.

## Controls

- Click a card, or pick it from the dock at the bottom: it opens and flips.
- **← / →** flip to the previous or next card. **1–7** open a card directly.
- **Esc**, **×** or a click on the table turns the card back over.
- **Deal again** replays the deal. The speaker button turns sound on or off (remembered per browser).

## Folder structure

```
├─ index.html                 page shell; title/description are injected from content.ts at build
├─ vite.config.ts
├─ .github/workflows/        deploy.yml (build → Pages)
├─ public/favicon.svg
├─ resume/resume.tex          resume source
└─ src/
   ├─ main.ts                 page wiring: dock, open → flip → close, keyboard, sound toggle
   ├─ content.ts              ★ ALL copy
   ├─ hero/
   │  ├─ scene.ts             renderer, camera, deal timeline, card poses, picking, open/turn animation
   │  ├─ assets.ts            card texture atlas, instanced card mesh, lights, dust
   │  └─ timeline.ts          deal timing + easing helpers
   ├─ ui/details.ts           the card back's markup, built from content.ts blocks
   ├─ lib/
   │  ├─ cards.ts             card ids, labels and names
   │  ├─ sound.ts             casino sounds synthesised with Web Audio
   │  ├─ codeforces.ts        live rating from the Codeforces API, cached
   │  └─ clock.ts             live local time
   └─ styles/main.css
```

## How it works

**One draw call for the deck.** All 52 cards are one `InstancedMesh`. Every face is drawn into one canvas texture atlas, and per-instance attributes pick the atlas cell (`aCell`) and how dimmed each card is (`aDim`). `onBeforeCompile` patches Three's standard material, so the cards keep real lighting.

**Opening a card without clipping.** The camera never moves. The chosen card glides to a spot computed in *camera space* (centred, at the depth where it fills the target height), so it's always the closest thing to the camera and nothing can cut through it. The other cards dim after lighting and sink back.

**The flip hand-off.** The 3D card turns 90° until it's edge-on and invisible. Then an HTML card of exactly the same size and corner radius turns the rest of the way, using a CSS perspective that matches the 3D camera's field of view. The details stay crisp, selectable and clickable. Stepping between cards spins the HTML card while the 3D cards swap out of sight.

**Sound.** No audio files. A riffle shuffle, card slides, flips and clay chip clacks are built from filtered noise bursts and short decaying sine partials, with a small synthetic room reverb. Browsers only allow sound after the first click, tap or key press.

**Performance.** Pixel ratio is capped (2 on desktop, 1.5 on mobile), and rendering pauses when the tab is hidden. Three.js loads after first paint, so the name and dock show instantly. Without WebGL the dock becomes the table and cards open as plain HTML.

**Reduced motion.** With `prefers-reduced-motion`, the cards are already dealt and open without animation.

## Deploy (GitHub Pages)

The site is served by GitHub Pages at **spiros.me** (the `CNAME` file). Pages can't run a build step on its own, so `.github/workflows/deploy.yml` builds the site with Vite and publishes `dist/`.

**One-time setup:** go to repo **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**. The custom domain stays as it is.

After that, every push to `main` redeploys.

**Files served as-is:** anything in the `PASSTHROUGH` list in `vite.config.ts` is copied into `dist/` unchanged by the `copy-legacy-pages` step. A `resume.pdf` in the repo root is picked up the same way; then set `links.resume: '/resume.pdf'` in `content.ts`.

To check locally before pushing:

```bash
npm run build && npm run preview
```
