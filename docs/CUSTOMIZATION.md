# Customization and CSP

## Themes and locale

Use `theme: "auto"` to follow `prefers-color-scheme`; live OS theme changes are observed and released by `destroy()`. `locale: "auto"` selects Japanese for `ja-*` browser locales and English otherwise.

The locale also picks among language-tagged `rdfs:label`, `skos:prefLabel` and `rdfs:comment` values. With `locale: "en"` or `"ja"` that language is preferred; with `"auto"` the browser's full language tag is, so a German reader sees `@de` labels even though the toolbar is in English. The order is the exact tag, the same primary subtag (`en-GB` for `en-US`), an untagged value, English, then the last value in the document.

## Triples view keyboard

In the Explore mode, keys are heard on the viewer itself, never on the host page: Enter expands the selected node, Backspace or Alt+← goes back, and Escape closes a start list opened over a drawing. None of them act while focus is in a text field. Click the diagram, or Tab to it, to give it focus.

## Narrow widths

Below 760px the Inspector is a sheet over the bottom of the diagram. It stays closed for the first drawing and after `startIri` or `explore()`, and opens when the reader selects a card, picks from a list, or picks a search result. While it is open, fits keep the drawing, and the selected card, in the part of the diagram it leaves. Closing it does not move the diagram. Wider viewers keep the Inspector as a side column.

## "Open" links

With `linkIris: true`, the triples view's Inspector shows an "Open" link for http(s) IRIs. Style it through `.ontologyviewer-root .ov-iri-link`; it inherits the text colour and is underlined, so it reads as a link in both themes.

## Styling tokens

Viewer CSS is scoped below `.ontologyviewer-root`. Override tokens without targeting internal DOM:

```css
.ontologyviewer-root {
  --ov-bg: #fff;
  --ov-fg: #1f2937;
  --ov-muted: #64748b;
  --ov-border: #d7dde5;
  --ov-toolbar-bg: #f8fafc;
  --ov-input-bg: #fff;
  --ov-hover: #eef2f7;
}
```

## Appearance hints

The existing ontology vocabulary conventions are supported:

```turtle
@prefix view: <https://example.org/ontology#> .
:Person a owl:Class ; view:icon "👤" ; view:color "#2563EB" .
```

Only validated `#RRGGBB`-family color hints are accepted by the model.

## External CSS / CSP

Set `injectStyles: false` and load `ontologyviewer.css` using a link. Cytoscape needs style attributes for canvas positioning, but its normally injected fixed style element is suppressed by ontologyviewer and the equivalent rule ships in the CSS file.

Recommended minimum directives depend on hosting. A CDN example is:

```http
Content-Security-Policy: default-src 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' https://cdn.jsdelivr.net; style-src-attr 'unsafe-inline'; img-src data: blob:
```

The module itself performs no network requests. `script-src` and `style-src` only authorize the browser to download files explicitly referenced by the host page.

External-CSS mode does not set an inline height. Its CSS default is 600px; override `.ontologyviewer-root { height: ... }` in trusted site CSS.
