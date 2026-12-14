/**
 * DOM construction for one viewer. Every piece of document-derived text goes
 * through `textContent`, never markup, because labels come from untrusted
 * Turtle (see security.test.ts).
 */
import type { Messages } from "../locale";
import type { LayoutName } from "../types";
import { DEFAULT_ZOOM, zoomLabel as formatZoom } from "../viewport";

export interface ExplorationDom {
  /** The Explore/All pair; shown only in the triples view. */
  modeGroup: HTMLElement;
  exploreButton: HTMLButtonElement;
  allButton: HTMLButtonElement;
  backButton: HTMLButtonElement;
  startButton: HTMLButtonElement;
  schemaToggle: HTMLLabelElement;
  schemaCheckbox: HTMLInputElement;
  /** The "where do you want to start?" list, over the canvas. */
  startOverlay: HTMLElement;
}

export interface ViewerDom {
  toolbar: HTMLElement;
  schemaButton: HTMLButtonElement;
  triplesButton: HTMLButtonElement;
  exploration: ExplorationDom;
  search: HTMLInputElement;
  searchResults: HTMLElement;
  layout: HTMLSelectElement;
  zoomLabel: HTMLElement;
  exportButton: HTMLButtonElement;
  stage: HTMLElement;
  graph: HTMLElement;
  message: HTMLElement;
  inspector: HTMLElement;
  stats: HTMLElement;
  legend: HTMLElement;
}

export function createDom(doc: Document, root: HTMLElement, messages: Messages, layoutName: LayoutName): ViewerDom {
  const toolbar = element(doc, "div", "ov-toolbar");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", messages.layout);
  const viewToggle = element(doc, "div", "ov-view-toggle");
  viewToggle.setAttribute("role", "group");
  const schemaButton = button(doc, messages.schemaView, "ov-btn-schema");
  const triplesButton = button(doc, messages.triplesView, "ov-btn-triples");
  viewToggle.append(schemaButton, triplesButton);

  const exploration = createExplorationDom(doc, messages);

  const search = doc.createElement("input");
  search.type = "search";
  search.className = "ov-search";
  search.placeholder = messages.searchPlaceholder;
  search.setAttribute("aria-label", messages.searchPlaceholder);
  search.setAttribute("aria-controls", "");

  const layout = doc.createElement("select");
  layout.className = "ov-layout-select";
  layout.setAttribute("aria-label", messages.layout);
  for (const name of ["fcose", "dagre"] as const) {
    const option = doc.createElement("option");
    option.value = name;
    option.textContent = name === "fcose" ? "fCoSE" : "Dagre";
    layout.appendChild(option);
  }
  layout.value = layoutName;

  const controls = element(doc, "div", "ov-controls");
  const zoomLabel = button(doc, messages.resetZoom, "ov-btn-reset-zoom");
  showZoom(zoomLabel, messages, DEFAULT_ZOOM);
  const exportButton = button(doc, messages.exportPng, "ov-btn-export", "⇩");
  controls.append(
    button(doc, messages.zoomOut, "ov-btn-zoom-out", "−"),
    zoomLabel,
    button(doc, messages.zoomIn, "ov-btn-zoom-in", "+"),
    button(doc, messages.fitToScreen, "ov-btn-fit", "⛶"),
    button(doc, messages.layout, "ov-btn-layout", "↻"),
    exportButton,
  );
  toolbar.append(
    viewToggle,
    exploration.modeGroup,
    exploration.backButton,
    exploration.startButton,
    exploration.schemaToggle,
    search,
    layout,
    controls,
  );

  const searchResults = element(doc, "div", "ov-search-dropdown");
  searchResults.setAttribute("role", "listbox");
  searchResults.hidden = true;

  const body = element(doc, "div", "ov-body");
  const stage = element(doc, "div", "ov-stage");
  const graph = element(doc, "div", "ov-graph");
  const message = element(doc, "div", "ov-message");
  message.hidden = true;
  stage.append(graph, exploration.startOverlay, message);

  const inspector = element(doc, "aside", "ov-inspector");
  inspector.setAttribute("aria-label", messages.inspector);
  inspector.appendChild(button(doc, messages.close, "ov-inspector-close", "×"));
  body.append(stage, inspector);

  const footer = element(doc, "footer", "ov-footer");
  const stats = element(doc, "div", "ov-stats");
  stats.setAttribute("role", "status");
  const legend = createLegend(doc, messages);
  footer.append(stats, legend);
  root.append(toolbar, searchResults, body, footer);
  return { toolbar, schemaButton, triplesButton, exploration, search, searchResults, layout, zoomLabel, exportButton, stage, graph, message, inspector, stats, legend };
}

function createExplorationDom(doc: Document, messages: Messages): ExplorationDom {
  // Explore/All is an exclusive choice like Schema/Triples, so it is a pair of
  // pressed buttons; Schema statements is an independent on/off, so it is a
  // checkbox, which also states its value without relying on colour.
  const modeGroup = element(doc, "div", "ov-view-toggle ov-triples-mode");
  modeGroup.setAttribute("role", "group");
  modeGroup.setAttribute("aria-label", messages.triplesModeLabel);
  const exploreButton = button(doc, messages.triplesExplore, "ov-btn-explore");
  exploreButton.title = messages.triplesExploreHint;
  const allButton = button(doc, messages.triplesAll, "ov-btn-all");
  allButton.title = messages.triplesAllHint;
  modeGroup.append(exploreButton, allButton);

  const backButton = button(doc, messages.explorationBack, "ov-btn-back ov-toolbar-btn", `← ${messages.explorationBack}`);
  backButton.title = messages.explorationBackHint;
  const startButton = button(doc, messages.explorationChooseRoot, "ov-btn-start ov-toolbar-btn");

  const schemaToggle = element(doc, "label", "ov-schema-toggle");
  schemaToggle.title = messages.schemaStatementsHint;
  const schemaCheckbox = doc.createElement("input");
  schemaCheckbox.type = "checkbox";
  schemaCheckbox.className = "ov-schema-checkbox";
  schemaCheckbox.setAttribute("aria-label", `${messages.schemaStatements} — ${messages.schemaStatementsHint}`);
  const schemaText = element(doc, "span", "ov-schema-text");
  schemaText.textContent = messages.schemaStatements;
  schemaToggle.append(schemaCheckbox, schemaText);

  const startOverlay = element(doc, "div", "ov-exploration-start");
  startOverlay.hidden = true;

  for (const control of [modeGroup, backButton, startButton, schemaToggle]) control.hidden = true;
  return { modeGroup, exploreButton, allButton, backButton, startButton, schemaToggle, schemaCheckbox, startOverlay };
}

function createLegend(doc: Document, messages: Messages): HTMLDetailsElement {
  const legend = doc.createElement("details");
  legend.className = "ov-legend";
  const summary = doc.createElement("summary");
  summary.textContent = messages.legend;
  const content = element(doc, "div", "ov-legend-content");
  for (const [label, className] of [["subClassOf", "ov-subclass"], ["skos:broader", "ov-broader"], [messages.inferred, "ov-inferred"]]) {
    const item = element(doc, "span", `ov-legend-item ${className}`);
    item.textContent = label;
    content.appendChild(item);
  }
  legend.append(summary, content);
  return legend;
}

export function appendHeading(doc: Document, parent: HTMLElement, text: string): HTMLHeadingElement {
  const heading = doc.createElement("h3");
  heading.textContent = text;
  parent.appendChild(heading);
  return heading;
}
export function appendSubheading(doc: Document, parent: HTMLElement, text: string): HTMLHeadingElement {
  const heading = doc.createElement("h4");
  heading.textContent = text;
  parent.appendChild(heading);
  return heading;
}
export function appendParagraph(doc: Document, parent: HTMLElement, text: string, className?: string): void {
  const paragraph = doc.createElement("p");
  if (className) paragraph.className = className;
  paragraph.textContent = text;
  parent.appendChild(paragraph);
}
export function appendDefinitionList(doc: Document, parent: HTMLElement, entries: Array<[string, string]>): void {
  const list = doc.createElement("dl");
  for (const [term, description] of entries) {
    const dt = doc.createElement("dt");
    dt.textContent = term;
    const dd = doc.createElement("dd");
    dd.textContent = description;
    list.append(dt, dd);
  }
  parent.appendChild(list);
}
export function appendListItem(doc: Document, list: HTMLElement, text: string): void {
  const item = doc.createElement("li");
  item.textContent = text;
  list.appendChild(item);
}
/** Shows the zoom level and keeps it inside the button's accessible name (WCAG 2.5.3, label in name). */
export function showZoom(target: HTMLElement, messages: Messages, zoom: number): void {
  const level = formatZoom(zoom);
  target.textContent = level;
  target.setAttribute("aria-label", `${messages.resetZoom}: ${level}`);
}

export function button(doc: Document, label: string, className: string, text = label): HTMLButtonElement {
  const result = doc.createElement("button");
  result.type = "button";
  result.className = className;
  result.textContent = text;
  result.setAttribute("aria-label", label);
  return result;
}
export function element<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className: string): HTMLElementTagNameMap[K] {
  const result = doc.createElement(tag);
  result.className = className;
  return result;
}
