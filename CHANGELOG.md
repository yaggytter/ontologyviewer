# Changelog

All notable changes to `ontologyviewer` are recorded here. The format follows Keep a Changelog and Semantic Versioning.

## [Unreleased]

## [0.4.0] — 2026-12-24

This release is for embedding the viewer in articles: start the exploration from a given element, move it from the page with `explore()`, link elements to their web pages, and find individual elements with the search. It also fixes the Explore mode's layout, selection reports and narrow-width Inspector.

### Added

- **`startIri` / `data-start-iri`.** The Explore mode starts from the given element instead of the start list. It only sets the starting point: `defaultView` and `triplesMode` stay as configured, and switching to the Explore mode later starts there. A document without that element shows the start list, with no error. The start leaves no empty Back step and does not take focus.
- **`instance.explore(iri): boolean`.** Switches to the triples view's Explore mode and draws `iri` as the starting element; within the Explore mode, Back returns to the previous starting element. When the Explore mode is already on screen, the cards the new root shares with the drawing stay put. An IRI the document cannot draw returns `false` and changes nothing; a destroyed instance throws, like the other methods.
- **`linkIris` / `data-link-iris`** (off by default). The triples view's Inspector, in both modes, shows an "Open" link under the selected element's name when its IRI is an `http:` or `https:` URL. Other schemes (including `javascript:` and `data:`), literals, blank nodes and the Schema view get none. The link opens a new tab with `rel="noopener noreferrer"` and is named for the element ("Open Vehicle in a new tab").
- **The triples view's search finds individual elements** by name, IRI or local name, with their types as the hint. Picking one makes it the starting element in the Explore mode, or selects it and dims the rest in the All mode. Literals and blank nodes are left out, and the Schema view's search is unchanged. The search field's hint says what it finds in each view.
- In the Explore mode, the search lists only elements that can be a starting point; the All mode lists every element it draws.
- `examples/start-and-links.html` shows `startIri`, `linkIris` and `explore()`.

### Fixed

- Picking a starting element that shares nothing with the current drawing (from search, a list or `explore()`) stacked every card at one point. Such a drawing is now laid out from scratch; a drawing that keeps cards still leaves them where they were.
- `onSelectionChange` was sometimes not called in the Explore mode, for example after picking from the start list, a connections row, or Back. It is now called once for each change, whatever caused it: never twice in a row with the same id, `undefined` when the selection is cleared, and never with a "+N more" group's id. It is also called with `undefined` when an `update()` fails or empties the document.

### Changed

- `onSelectionChange` now runs in a microtask just after the change instead of in the middle of it, so a callback may use the instance (even `explore()` or `destroy()`), and an exception it throws no longer interrupts the drawing; it is reported through `reportError`.
- At widths below 760px the Inspector sheet opened with every drawing and could hide the starting element. It now waits for the reader to select something, fits leave out the part it covers, and closing it leaves the diagram where it is.

## [0.3.0] — 2026-12-14

This release follows the triples view of the Ontology-Driven Development VS Code extension 0.9.0, and its display-language labels.

### Added

- **The Triples view explores by default.** It no longer draws every triple at once. Pick a starting element from a list of the best-connected ones, by name, or from the toolbar search. The view draws that element and what is one edge away. Click a node (or select it and press Enter) to expand it. **Back**, Backspace or Alt+← undoes a step. Keys are heard on the viewer only, never while typing in a field, so host pages and other viewers are unaffected.
- **Cards instead of value nodes.** Literals and standard-vocabulary values are rows on their subject's card, and `rdf:type` is a type chip. Pressing a chip for a class the document declares makes that class the starting element. More than 8 edges with the same predicate and direction collapse into "+N more".
- **Schema statements are hidden** (`rdfs:domain`, `rdfs:range`, `rdfs:subClassOf`, `rdfs:subPropertyOf`) unless **Schema statements** is on. The Schema view remains the place to read the schema.
- **Connections list.** In the Explore mode the Inspector lists the selected node's types, values and connections by predicate. Each row can become the starting element, a drawn neighbor can be expanded, and a "+N" group can be opened, so the view can be explored with the keyboard alone.
- **Layout.** The first drawing places neighbors on rings around the starting element. Later steps keep drawn nodes where they are and place only the new ones. With `storageKey`, positions are saved under a separate `explore` key.
- **All** mode draws every parsed triple, as the triples view did before. `triplesMode: "all"` / `data-triples-mode="all"` starts there.
- **Labels in the viewer's language.** When a class or property has labels or comments in several languages (`rdfs:label "Component"@en, "部品"@ja`), the Schema and Triples views show the one matching `locale` — or, for `auto`, the browser's language — then an untagged one, then English. Previously the last one in the document was shown. Documents without language tags render exactly as before.

### Changed

- `exportPng()` rejects when nothing is drawn (the Explore mode before a starting element is chosen), and the toolbar's export button is disabled then.
- Individuals in the triples view have their own colour.
- **Node.js 22 or newer** (`engines.node` was `>=20`). Node.js 20 reached end of life in April 2026. The published bundle runs in browsers and is unaffected; this only concerns installing and developing the package.
- The zoom level button's accessible name now contains the level it shows ("Reset zoom: 100%"), as WCAG 2.5.3 *Label in Name* asks.
- Runtime dependencies: cytoscape 3.35.1, cytoscape-dagre 4.1.0 (which bundles dagre itself) and n3 2.13.12. The minified bundle is smaller (228 KiB gzip).
- Triples-view cards are sized from their measured label instead of Cytoscape's deprecated `width: "label"`.

### Security

- Development dependencies updated to clear every `npm audit` advisory, including the full tree (vitest 5, happy-dom 21, eslint, typescript-eslint, Playwright).
- Type checking and declaration output use TypeScript 7 (`@typescript/native`); TypeScript 6 stays installed only for typescript-eslint's parser, which does not support 7 yet. `@types/cytoscape` is dropped because cytoscape ships its own types.
- `npm run verify` fails when `package-lock.json` resolves a package from anywhere but registry.npmjs.org (`scripts/check-lockfile.mjs --fix` rewrites proxy URLs).
- `.npmrc` sets `ignore-scripts=true`, so installing never runs dependency install scripts.
- Releases run from `release.yml`: a tagged version is verified, packed once with a checksum, attached to a draft GitHub Release, and published to npm only after a reviewer approves the protected `npm-publish` environment. Publishing uses npm Trusted Publishing (OIDC, no stored token) with provenance.
- CI tests Node.js 22, 24 and 26, pins every action to a commit SHA, does not keep the checkout credentials, and Dependabot proposes npm and Actions updates after a 7-day cooldown.

### Fixed

- The All mode drew no edges for many nodes with cytoscape 3.35: a node sized with `width: "label"` could be judged as taking up no space before its label was measured, and that verdict was shared by every node with the same style.

### Deprecated

- `compactTriples` and `data-compact-triples`. The Explore mode replaces the **Compact** toggle, which is removed. `false` still starts the triples view in the All mode; `true` has no effect.

## [0.2.0] — 2026-09-06

### Added

- Compact Triples view, enabled by default. Leaf annotation nodes — literals and standard vocabulary terms that nothing points out of — are folded into the nodes that reference them, so a datatype property reads `createdAt / range: dateTime` instead of drawing boxes for its label and its shared `xsd:string` range. On a 1182-triple schema ontology this took the raw triples view from 741 nodes and 1182 edges to 246 nodes and 349 edges (-67% / -70%). `rdfs:label` and `rdfs:comment` are folded without a fact line because `buildGraphModel` already copies those values onto the node, so drawing them again was pure duplication.
- `compactTriples` option and `data-compact-triples` attribute to control the initial state, plus a **Compact** checkbox in the toolbar (triples view only) to expand and re-fold at runtime. A checkbox rather than a pressed button because compaction is an independent on/off, unlike the mutually exclusive Schema/Triples selection — and because it states its value without depending on colour.

### Changed

- Triples-view nodes now size to their content and wrap their label instead of using a fixed 154x54 box with `ellipsis` truncation, which is required for the folded statements to be visible.

[0.4.0]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.4.0
[0.3.0]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.3.0
[0.2.0]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.2.0

## [0.1.2] — 2026-08-24

### Fixed

- point repository, issues, homepage, and release links at the standalone yaggytter/ontologyviewer repository

[0.1.2]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.1.2

## [0.1.1] — 2026-08-24

### Added

- Inert `<script type="text/turtle" class="ontologyviewer">` sources for raw, unescaped Turtle IRIs.
- Example index navigation and a raw-Turtle embedding demo.

### Fixed

- Correct package repository, issue, and homepage metadata to point to the standalone `ontologyviewer` repository.
- Defer `startOnLoad` scanning until the page load is stable so Gatsby/React hydration cannot remove an early Viewer on intermittent first visits.
- Use Cytoscape's default wheel sensitivity to avoid console warnings while preserving browser-appropriate mouse-wheel zoom.
- Keep multiline Schema labels inside their cards.
- Represent every parsed quad in Triples view and distinguish quoted literal nodes from resources.

[0.1.1]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.1.1

## [0.1.0] — 2026-08-19

### Added

- Standalone browser/npm/CDN ESM package for read-only Turtle visualization.
- Schema cards and raw Triples view with fCoSE and Dagre layouts.
- Search, neighborhood focus, Inspector, statistics, legend, pan/zoom/fit, node dragging, and PNG Blob export.
- Multiple isolated instances with explicit scan/update/destroy lifecycle.
- Safe syntax-error UI and recovery through `update()`.
- Optional, validated and view-namespaced localStorage persistence.
- Light/dark/auto themes and English/Japanese/auto locale.
- Scoped CSS and external-CSS CSP mode.
- Default/named JavaScript exports and TypeScript declarations.
- Unit/integration coverage gates and Chromium/Firefox/WebKit E2E tests.
- Packed-consumer, declaration, manifest, and 600 KiB gzip checks.
- Independent CI and tokenless npm OIDC Trusted Publishing workflow.
- English/Japanese README, API, customization, troubleshooting, development, publishing, security, privacy, and contribution documentation.

### Security

- Ontology-derived content is rendered through DOM `textContent`, never an HTML parser sink.
- No network/telemetry APIs or editor write operations are present.
- Exact dependency versions and a committed lockfile; clean audit at release preparation.

[0.1.0]: https://github.com/yaggytter/ontologyviewer/releases/tag/v0.1.0
