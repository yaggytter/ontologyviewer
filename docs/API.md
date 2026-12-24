# API Reference

## Exports

```ts
import ontologyviewer, { initialize, render, getInstance } from "ontologyviewer";
```

The default export contains the same three functions.

## `initialize(options?): OntologyViewerManager`

Options extend `OntologyViewerOptions` and add:

- `startOnLoad?: boolean` — scan immediately when the document is already complete; otherwise scan once at `window.load`, after parser-inserted async/deferred scripts and framework hydration have had a chance to finish.
- `selector?: string` — default `pre.ontologyviewer, script[type="text/turtle"].ontologyviewer`.

The manager exposes:

- `ready: Promise<readonly OntologyViewerInstance[]>`
- `instances()`
- `getInstance(element)`
- `scan(root?)` — explicit dynamic-DOM scan; no MutationObserver is installed.
- `destroyAll()`

## `render(element, options?): OntologyViewerInstance`

Rendering the same live source twice returns its existing instance. The source is hidden but retained. Destroying the instance restores the source's prior `hidden` and `aria-hidden` state.

The default scanner accepts both `<pre class="ontologyviewer">` and inert `<script type="text/turtle" class="ontologyviewer">` sources. Prefer the inert script when writing Turtle directly in HTML because it preserves ordinary `<...>` IRIs; a `<pre>` must follow HTML syntax and use `&lt;`. Both are read through `textContent`.

### `OntologyViewerOptions`

| Option | Values | Default |
| --- | --- | --- |
| `height` | numeric CSS length | `600px` |
| `theme` | `auto`, `light`, `dark` | `auto` |
| `locale` | `auto`, `en`, `ja` | `auto` |
| `layout` | `fcose`, `dagre` | `fcose` |
| `defaultView` | `schema`, `triples` | `schema` |
| `triplesMode` | `explore`, `all` | `explore` |
| `startIri` | IRI, non-empty, max 2048 characters | start list |
| `linkIris` | boolean | `false` |
| `baseIri` | absolute or relative IRI | `document.baseURI` |
| `storageKey` | non-empty string, max 200 characters | persistence off |
| `injectStyles` | boolean | `true` |
| `onReady` | `(instance) => void` | — |
| `onError` | `(error, instance) => void` | — |
| `onSelectionChange` | `(id | undefined) => void` | — |

`baseIRI` remains as a deprecated alias for `baseIri`.

`onSelectionChange` is called once for each change of the selected element, with its IRI or `undefined` when nothing is selected (including after an `update()` that fails or empties the document). It runs in a microtask just after the change, never in the middle of a drawing, so the callback may use the instance, including `explore()` or `destroy()`. An exception it throws is reported through `reportError` and does not affect the viewer.

`startIri` names the element the Explore mode starts from, instead of the start list. It only sets that starting point: `defaultView` and `triplesMode` stay as configured, so a viewer that opens on the Schema view or the All mode starts the exploration there when the reader switches to the Explore mode. If the document has no such element, the start list appears as usual and no error is raised. The starting point leaves no Back step, and the viewer does not take focus from the page. After `update()`, the root is kept while the new document still has it.

`linkIris: true` adds an "Open" link under the selected element's name in the triples view's Inspector (the Explore and All modes). Only IRIs that parse with `URL` as `http:` or `https:` get one; other schemes such as `javascript:` or `data:`, literals, blank nodes and the Schema view never do. The link opens a new tab with `rel="noopener noreferrer"`, and its accessible name gives the element's name and says it opens a new tab ("Open Vehicle in a new tab"). Many IRIs only name things and have no page behind them, which is why it is off by default. The viewer never fetches an IRI itself.

In the triples view, the toolbar search also finds the graph's individual elements by name, IRI or local name, with their types as the hint; literals and blank nodes are left out. Picking one roots the exploration at it, or in the All mode selects it and dims the rest. The Schema view's search is unchanged.

`compactTriples` (0.2.0) is deprecated: the Explore mode replaced the Compact toggle. `compactTriples: false` and `data-compact-triples="false"` still start the triples view in the All mode; `true` has no effect. `triplesMode` and `data-triples-mode` take precedence.

With `storageKey`, node positions are saved per drawing: `schema`, `triples` (the All mode, the same key as before 0.3.0) and `explore`. The Explore mode keeps the position of every node it has drawn, so a node walked to earlier returns to where it was left.

## Instance

- `status`: `loading | ready | error | empty | destroyed`
- `error`: the current `{ message, line?, column?, cause? }`
- `container`: generated root element
- `sourceElement`: original source
- `update(turtle): Promise<void>` — reparses and re-renders. Invalid input replaces the graph with an error; a later valid update recovers.
- `fit(): void`
- `runLayout(name?): void`
- `exportPng(): Promise<Blob>` — rejects when nothing is drawn, such as the Explore mode before a starting element is chosen.
- `explore(iri): boolean` — switches to the triples view's Explore mode and draws `iri` as the starting element. Within the Explore mode, Back returns to the previous starting element, as after a pick on screen; it does not switch the view or mode back. When the Explore mode is already on screen, the cards the new root shares with the drawing stay where they are. Returns `false` and changes nothing when the document has no such element to draw. It does not take focus from the page.
- `destroy(): void` — idempotent; releases Cytoscape, observers, media listeners, DOM listeners, timers, and map references.

Methods other than `destroy()` throw after destruction.

## Element attributes

`data-height`, `data-theme`, `data-locale`, `data-layout`, `data-default-view`, `data-triples-mode`, `data-start-iri`, `data-link-iris`, `data-base-iri`, and `data-storage-key` map to the corresponding options. Explicit API options take precedence. `data-link-iris` is on when present with no value or `"true"`.
