# kosarevsky.dev

A personal studio for software, games, books, agent architecture and AI-assisted music as Anima Dao. Static HTML, CSS and JavaScript modules, with a locally bundled Three.js scene.

## Living Universe 14.0

- Pick a project, choose **Find a path**, then **Compare paths**. Deep meaning excludes four broad infrastructure topics as intermediate stops. Fewest hops includes the whole technology graph. Identical paths share a row. A gold step marks a shared tool or infrastructure. An unavailable Evidence route stays empty.
- Removing a gold crossing on the galaxy map would disconnect regions, considering all tiers. In Engineering, task groups and tool lists follow the active time slice. Search for either spelling of Anima Dao to see music and dependency analysis separately.
- **Why connected?** shows source scope, file role or E5 signal. E5 suggestions scoring below 65 carry the Hypothesis label. The comparison and evidence module loads on demand, capped at 4 KiB gzip. The overview including the index remains under 20 KiB gzip.
- The Actions summary records each galaxy’s top three available Meaning destinations. The optional sixth field of an exact review in `scripts/atlas-reviewed.json` identifies the v14 batch by shared task, technique or incidental detail. These judgments never train or rank the graph. The denominator counts reviewed directional slots. First predictions are frozen before a later editorial label and removed with withdrawn repositories. Transfer points at or above 20%, possible name collisions and missing links are review prompts only.

- The build renders the whole catalog in HTML. Six picks are shown by default when JavaScript runs. The full catalog and filters have shareable URLs such as `?category=games#projects`. Links to individual projects reveal hidden cards.
- Edit `scripts/studio.mjs` for the featured order, artwork and three static project stories. The build adds their URLs to the sitemap. Original JPEG files in `src/previews` stay out of the public build.
- Use **Atlas** for the overview or **Find in atlas** to enter the current portal ecosystem. **Views** holds timeline, overlays, paths and inspection tools. **Take a tour** loads the authored itineraries in `assets/tours.js` only on demand. They use current public nodes without adding inferred graph edges.
- Hashes are derived from the delivered bytes of each resource after versioning its dependencies. An index update can reuse the poster, CSS and 3D scene whenever their contents are unchanged.

## Content and behavior

- Twenty-two selected projects: A MOVE AGO, Herdr Field Guide, microGPT in Fortran, Axiom Spacetime, Laconian, Agent Anvil, Axiom Edge, Lifeboat, Orbita, YU / Living Jade, CHA / Living Mountain, Parallel Worlds, Alpha Surgeon, ZERO CORPUS, AURIC OATH, Astro Courier, Salvo, Aximo, albu-mcp, ShapeWitness, StreamSplit and ajpegli. The collection contains seven AI / ML projects, six games, four tools and five Research entries. The first four retain their larger featured cards. Axiom Spacetime links to its public manuscript, derivation and interactive plots, with a Private solver label and no code link. Fortran remains a Private project without links. ZERO CORPUS links to the psychological 3D horror game and uses its public main-menu screenshot. AURIC OATH links to the playable six-mission platformer; its source repository has not been verified. Axiom Spacetime and AURIC OATH use screenshots of the public research site and actual gameplay. The older four projects remain under Earlier experiments.
- Herdr Field Guide is a selected entry under AI / ML with a Read the guide action and the verified English destination at herdr.kosarevsky.dev/en/. It is an independent engineering guide, not the Herdr application; its upstream repository is not presented as the guide source.
- Laconian and Agent Anvil are listed under AI / ML. Laconian links to its public site and repository, with its benchmark explicitly described as in development. Agent Anvil links to its CI evaluation harness repository. Both use project-owned visual assets.
- Axiom Edge is labelled as a mobile AI prototype, and Lifeboat as a macOS preview with snapshot imports. ShapeWitness and StreamSplit link to their public repositories; their Python and JavaScript packages are published. Astro Courier links to its playable browser game and public source. These five cards use original abstract SVG artwork, rather than product screenshots.
- Research includes Orbita, YU / Living Jade, CHA / Living Mountain and Parallel Worlds alongside Axiom Spacetime. YU links to its English edition; CHA is explicitly Russian-language. Their project-owned hero images are locally resized WebP previews. Parallel Worlds opens its English atlas with `?lang=en` and uses an original abstract timeline SVG. Orbita uses a local abstract orbit illustration.
- Books has its own section and header link between Projects and Music. Secure AI Agent Architecture uses a graphite and gold cover featuring a mechanical bee with online reading and GitHub source links. AI Agent Design Patterns is an eighteen-chapter Russian-language online draft, with links to the public reading site and website source only. Both books are excluded from project filters and counts; the old #project-book anchor is retained. The collection contains twenty-two projects plus two books.
- The site and 404 page are English only. Old language links and saved language preferences no longer change the page.
- Motion choices are saved locally when storage is available. Multiverse Node supports pointer and keyboard rotation and sends a probe between two portals. Rendering pauses when offscreen or in a background tab and respects reduced motion; paused jumps resolve instantly. A local still preview remains visible while loading or if 3D rendering fails.
- Lattice, Mirror and Ember are persistent 3D spaces with planets, near dust and distant stars. The portal uses a mapped camera to show the next universe with depth parallax. During a jump, that same view opens around the artifact; arrival keeps its scene and camera mapping before choosing the next destination. Two bounded offscreen targets render locally, without remote models or textures.
- Magnetic plasma orbits and ion dust surround the reactor. The 3.2-second jump opens its shell and drives a bounded refractive wave and wormhole streaks; all travel effects resolve on pause or arrival. Ember contains an opaque black-hole horizon and a tilted, animated accretion disc. These are artistic spacetime effects, not a physics simulation.
- Anima Dao includes Spotify and YouTube Music links. Spotify receives no request until the visitor clicks Load Spotify player. The embedded artist player does not autoplay; available playback depends on Spotify. Direct links remain visible if the embed is blocked.
- No third-party fonts, analytics or runtime project API. Local project previews are lazy-loaded.

[PROJECTS.md](PROJECTS.md) records public sources and editorial limits. Edit `index.html` for page copy, `404.html` for the missing-page message, and `assets/projects.js` for project descriptions. Dynamic control labels live in `assets/app.js` and `assets/multiverse.js`.

## Local development

Use Node.js 22+ and Python 3:

```sh
npm ci --ignore-scripts
npm run check
npm run dev
```

Open <http://127.0.0.1:4173>. `npm run dev` builds and serves `dist/`; run it again after editing. The build copies only public files and bundles `src/multiverse/scene.js` into `dist/assets/multiverse-scene.js`. Documentation, source modules, prototypes, dependencies, tests and QA screenshots are excluded. Three.js and esbuild are pinned build dependencies; the browser loads the scene locally on demand, without a runtime CDN.

The homepage and [isolated prototype](prototypes/multiverse/README.md) share `src/multiverse/` for scene construction, portal effects and transit state. `npm run prototype` serves the prototype at <http://127.0.0.1:4174>; `npm run prototype:build` builds it without serving.

## Validation

`npm run check` validates English-only pages, project/filter data, public source owners, local previews, anchors, module imports, external link attributes, JavaScript syntax, source payload size, and motion/accessibility hooks. It also checks scene loading and lifecycle behavior and runs the shared transit, gesture and geometry/raycast tests.

Run `npm run build && npm run check:dist` before publication. The output check parses the delivered modules, verifies the scene export and all local HTML/CSS/module references, rejects external runtime imports and non-public output, and enforces budgets of 1,500,000 bytes for built HTML plus assets and 220 KiB gzip for the scene. The source HTML plus assets budget remains 1,000,000 bytes. Browser review covers desktop/mobile layout, scene controls and fallback, project filters, the music player, 404, console errors, horizontal overflow and English behavior with old language links/preferences.

## Publication

Repository: <https://github.com/dKosarevsky/kosarevsky.dev>. Production: <https://kosarevsky.dev/>.

Changes are prepared on feature branches and reviewed through pull requests. GitHub Actions installs the locked dependencies, runs source/runtime tests, builds and validates the delivered output for every pull request. A push to `main` or a manual workflow run performs the same checks and deploys `dist/` to GitHub Pages. Verify the Actions result and the live page after deployment.

The studio refresh was deployed with HTTPS and both apex/www verified on 2026-10-22. The English-only update was merged through [PR #2](https://github.com/dKosarevsky/kosarevsky.dev/pull/2) on 2026-10-23. Further content changes remain on feature branches until merged. DNS does not need changing for content releases.

## Domain configuration

GitHub Pages uses custom domain `kosarevsky.dev` with Enforce HTTPS enabled. Cloudflare records are DNS-only:

| Name | Type | Value |
| --- | --- | --- |
| `@` | A | `185.199.108.153` |
| `@` | A | `185.199.109.153` |
| `@` | A | `185.199.110.153` |
| `@` | A | `185.199.111.153` |
| `www` | CNAME | `dkosarevsky.github.io` |

Preserve unrelated mail, verification and project subdomain records. See the [GitHub custom domain guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
