# spiros.me

Personal portfolio for Spiros Spiliopoulos. The theme is poker as probability: a scroll-driven Three.js hero deals a hand, shows Monte Carlo equity at each street, and dissolves into a convergence plot.

**Stack:** Vite + TypeScript (vanilla), Three.js, GSAP + ScrollTrigger, Lenis. Deploys to GitHub Pages via GitHub Actions.

## Run it

You need Node 18 or newer (`node -v`). The commands are the same on macOS and Windows.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally (use this for Lighthouse)
```

## Editing content

**All copy is in [`src/content.ts`](src/content.ts).** Search it for `[PLACEHOLDER]`. Until you fill a placeholder, its link renders as plain text. In `npm run dev` placeholders get a dashed red outline, and the console lists every one still unfilled.

To fill in:
- `links.linkedin`, `links.email`, `links.resume`: put the PDF at `public/resume.pdf` and set `resume: '/resume.pdf'`
- `projects[].repo`: full GitHub URLs (until then they fall back to your profile)
- `projects[1].preview.image`: dashboard screenshot, e.g. `public/previews/dashboard.webp`
- `competitive.codeforcesHandle` and the platform profile URLs
- `education.expected`

**Project order is the board:** `projects[0..2]` are the flop (most important), `[3]` the turn, `[4]` the river. Each is paired with the matching card in `hero.deal.board`. Reorder the array to re-deal.

You can change the dealt hand in `hero.deal`. The equity numbers are computed, not typed in, so they update automatically.

## Folder structure

```
├─ index.html                 page shell; title/description are injected from content.ts at build
├─ vite.config.ts
├─ .github/workflows/        deploy.yml (build → Pages), activity.yml (nightly data refresh)
├─ public/
│  ├─ favicon.svg
│  └─ models/                 phase 2: baked .glb files go here
└─ src/
   ├─ main.ts                 entry: render → worker → scroll → lazy 3D → lazy sections
   ├─ content.ts              ★ ALL copy + placeholders
   ├─ scroll.ts               Lenis + ScrollTrigger (hero progress, reveals, anchor links)
   ├─ hero/
   │  ├─ scene.ts             renderer, camera, scroll timeline → card/particle/camera state
   │  ├─ assets.ts            ★ all geometry/materials/lights (swap point for glTF)
   │  ├─ timeline.ts          scroll windows shared by the scene and the overlay; sim sizes
   │  └─ overlay.ts           DOM text over the canvas (name, equity readout, sim stats)
   ├─ lib/
   │  ├─ equity.ts            7-card hand evaluator + Monte Carlo
   │  ├─ equityJobs.ts        deal / head-to-head jobs
   │  ├─ equity.worker.ts     runs those jobs off the main thread
   │  ├─ equityClient.ts      promise wrapper (falls back to main thread)
   │  └─ clock.ts             Adelaide clock
   ├─ sections/
   │  ├─ render.ts            section markup from content.ts
   │  ├─ previews.ts          project previews (lazy)
   │  └─ codeforces.ts        API + cache + price-style chart (lazy)
   └─ styles/main.css
```

## Key concepts

**Renderer, scene, camera.** The *renderer* (`THREE.WebGLRenderer`) owns the `<canvas>` and draws once per frame. The *scene* is a tree of objects: meshes, points, lights. The *camera* (`PerspectiveCamera`) is the eye. Each frame we position everything, then call `renderer.render(scene, camera)`.

**Materials and lighting.** Cards use `MeshStandardMaterial`, a physically based material lit by a soft key light, a cool rim light from behind, and a dim hemisphere fill (`createLights`). `ACESFilmicToneMapping` compresses the highlights the way a film camera would. The particles use a `ShaderMaterial`: you write the GLSL yourself and lights don't apply.

**Instancing.** All 52 cards are one `InstancedMesh`. That is one geometry, one material and one draw call, with a separate 4×4 matrix per card. Every card face is drawn into one canvas texture atlas, and a per-instance attribute (`aCell`) tells the shader which part of the atlas to show. The whole scene is about 4 draw calls (the budget was 150).

**Shader patching.** `onBeforeCompile` adds a few lines to Three's built-in standard shader. It samples the atlas and adds a noise-based dissolve, so the cards keep real lighting.

**GPU morphing.** Each particle stores a start position (on a card) and a target (on a Monte Carlo path). The vertex shader blends between them using one uniform (`uMorph`). Moving 10,000 points costs one number upload per frame.

**ScrollTrigger timelines.** The hero section is 520vh tall, and its inner stage is `position: sticky`. ScrollTrigger maps scroll position from the hero's top to its bottom onto `p` = 0…1. Everything in the scene is a pure function of `p`, using the windows in `timeline.ts`, so scrolling backwards plays the animation in reverse. Lenis smooths the wheel input and drives ScrollTrigger from GSAP's ticker, so they share one animation frame.

**Performance.** Pixel ratio is capped (2 on desktop, 1.5 on mobile). Rendering pauses when the hero is off screen or the tab is hidden. Three.js loads after first paint. Previews and the Codeforces panel load only when you scroll near them. The simulation runs in a Web Worker.

**Depth of field** is faked per particle: dust motes far from the focus distance get bigger and fainter discs. This is much cheaper than a post-processing bokeh pass. It's off on mobile.

**Reduced motion.** With `prefers-reduced-motion`, the hero renders one still frame (all cards dealt, every street's equity listed), there is no smooth scrolling and there are no reveals.

## Phase 2: Blender → bake → glTF → Three.js

The hero only talks to the interfaces in `src/hero/assets.ts` (`CardSet`, `createLights`, and so on). Swapping procedural cards for modelled ones only changes that file.

1. **Model** in Blender. Keep it low-poly: a card is a bevelled slab of about 100–300 tris. Apply scale (Ctrl+A) and use metres; the cards here are 0.64 × 0.896 units.
2. **UV unwrap** a second UV map for the bake with no overlaps (Smart UV Project, about 0.02 margin).
3. **Bake** in Cycles: *Bake type = Combined* (or Diffuse with Direct + Indirect) into a new image of **1024² or 2048²**. Bake lighting only for objects that don't move relative to their lights. For cards that move and flip, bake ambient occlusion and keep real-time lights.
4. **Export** with *File → Export → glTF 2.0 (.glb)*: +Y Up, Apply Modifiers, include UVs and normals, materials *Export*, images *WebP* (or JPEG).
5. **Compress.** Use meshopt, which `loadModel()` already supports:
   ```bash
   npx @gltf-transform/cli optimize in.glb public/models/cards.glb --compress meshopt --texture-compress webp --texture-size 2048
   ```
   Draco gives slightly smaller files but needs its WASM decoder copied into `public/`. For files this small, meshopt is simpler. Aim for under 1 MB per model, and keep textures at 2048² or below (1024² for mobile variants).
6. **Load.** Put files in `public/models/` and call `await loadModel('/models/cards.glb')` from a new `createCards()`. `loadModel` switches baked meshes to `MeshBasicMaterial` so the lighting isn't applied twice. Pull the card mesh's geometry and texture into an `InstancedMesh` and keep returning a `CardSet` (`{ mesh, uniforms: { uDissolve }, dispose }`). `scene.ts` doesn't change.
7. Keep the procedural version as a fallback if the load fails.

## Deploy (GitHub Pages)

The site is served by GitHub Pages at **spiros.me** (the `CNAME` file). Pages can't run a build step on its own, so `.github/workflows/deploy.yml` builds the site with Vite and publishes `dist/`.

**One-time setup:** go to repo **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**. The custom domain stays as it is.

After that, every push to `main` redeploys. So does the nightly "Refresh practice activity" workflow, so `/prep/` picks up fresh data.

**Older pages:** `/prep/` and its files (`prep.js`, `prep.css`, `style.css`, `data/`) are copied into `dist/` unchanged by the `copy-legacy-pages` step in `vite.config.ts`. Add anything else that should be served as-is to the `PASSTHROUGH` list there. A `resume.pdf` in the repo root is picked up the same way; then set `links.resume: '/resume.pdf'` in `content.ts`.

To check locally before pushing:

```bash
npm run build && npm run preview
```
