/** A single, fully isolated ontology viewer instance. */
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import dagre from "cytoscape-dagre";
import type { LayoutName, OntologyViewerError, OntologyViewerInstance, OntologyViewerOptions, ViewerStatus, ViewMode } from "./types";
import { parseTurtle } from "./rdf/parser";
import { buildGraphModel, type OntologyGraph } from "./rdf/graphModel";
import { buildSchemaModel, type SchemaModel } from "./rdf/schemaModel";
import { labelLanguageFor } from "./rdf/labelLanguage";
import { isDarkTheme } from "./theme";
import { getMessages } from "./locale";
import { searchSchema, searchTriples, type SearchResult } from "./search";
import { DEFAULT_ZOOM, fitViewport, readableFitZoom, revealOffset, zoomStep } from "./viewport";
import { layoutStorageKey, loadLayout, saveLayout, type LayoutNamespace } from "./persistence";
import { allTriplesElements, layoutOptions, schemaElements, schemaStyles, triplesStyles } from "./graphStyles";
import { button, createDom, element, showZoom } from "./ui/dom";
import { createSearchBox } from "./ui/searchBox";
import { createInspectorSheet } from "./ui/inspectorSheet";
import { iriLink } from "./ui/iriLink";
import { renderEntityInspector, renderRelationInspector, renderTripleEdgeInspector, renderTripleNodeInspector } from "./ui/inspector";
import { createExplorationController } from "./explore/explorationController";
import { drawExploration } from "./explore/explorationDrawing";
import { GROUP_ID_PREFIX } from "./explore/exploration";

let pluginsRegistered = false;
function registerPlugins(): void {
  if (pluginsRegistered) return;
  cytoscape.use(fcose);
  cytoscape.use(dagre);
  pluginsRegistered = true;
}

type Position = { x: number; y: number };

const PERSIST_DELAY_MS = 100;
const FIT_PADDING = 42;
const FOCUS_PADDING = 70;
/** Space kept between a revealed card and the narrow Inspector sheet. */
const REVEAL_PADDING = 12;

export function createViewer(
  sourceElement: HTMLElement,
  initialTurtle: string,
  options: OntologyViewerOptions,
  onDestroy: () => void,
): OntologyViewerInstance {
  registerPlugins();
  const doc = sourceElement.ownerDocument;
  ensureCytoscapeStyleMarker(doc);
  const locale = options.locale ?? "auto";
  const messages = getMessages(locale);
  const labelLanguage = labelLanguageFor(locale, typeof navigator === "undefined" ? undefined : navigator.language);
  const root = doc.createElement("section");
  root.className = "ontologyviewer-root";
  if (options.injectStyles !== false) root.style.height = options.height ?? "600px";
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", messages.schemaView);
  sourceElement.insertAdjacentElement("afterend", root);

  let currentLayout: LayoutName = options.layout ?? "fcose";
  const dom = createDom(doc, root, messages, currentLayout);
  const sheet = createInspectorSheet(root, dom.inspector);
  let status: ViewerStatus = "loading";
  let currentError: OntologyViewerError | undefined;
  let schema: SchemaModel = { entities: [], relations: [], isEmpty: true };
  let graph: OntologyGraph = { nodes: [], edges: [] };
  let currentView: ViewMode = options.defaultView ?? "schema";
  let dark = isDarkTheme(options.theme ?? "auto");
  let cy: cytoscape.Core | undefined;
  let destroyed = false;
  let focusedId: string | undefined;
  let persistTimer: ReturnType<typeof setTimeout> | undefined;
  let syncingSelection = false;
  let reportedSelection: string | undefined;
  /** `startIri` is tried once, on the first document that renders. */
  let startIri = options.startIri;
  const abort = new AbortController();
  const { signal } = abort;

  const exploration = createExplorationController({
    elements: dom.exploration,
    messages,
    initialMode: options.triplesMode ?? "explore",
    getRenderedView: effectiveView,
    inspector: dom.inspector,
    resetInspector,
    onModeChange: () => {
      clearInspector();
      renderGraph();
      updateStats();
    },
    onExplorationChange: () => {
      if (!cy || effectiveView() !== "triples") return;
      drawExplorationNow(false);
      selectOnCanvas(exploration.selectedId());
    },
    onReaderPick: () => sheet.open(),
    linkFor: options.linkIris ? (node) => iriLink(doc, node, messages) : undefined,
    onSelectionChange: (id) => {
      // Off screen (schema view, All mode) the explored node is not a
      // selection; switching views redraws and reports in renderGraph.
      if (!exploration.isExploring()) return;
      selectOnCanvas(id);
      reportSelection(id);
    },
  });
  exploration.install(signal);

  const searchBox = createSearchBox({
    doc,
    input: dom.search,
    results: dom.searchResults,
    messages,
    find: (query) => effectiveView() === "schema" ? searchSchema(schema, query) : searchTriples(schema, graph, query),
    onSelect: selectSearchResult,
    onClear: clearFocus,
  });
  searchBox.install(signal);

  applyTheme(root, dark);

  const instance: OntologyViewerInstance = {
    container: root,
    sourceElement,
    get status() { return status; },
    get error() { return currentError; },
    async update(turtle: string): Promise<void> {
      ensureAlive();
      sourceElement.textContent = turtle;
      renderSource(turtle);
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      status = "destroyed";
      if (persistTimer) clearTimeout(persistTimer);
      abort.abort();
      resizeObserver?.disconnect();
      if (mediaQuery) mediaQuery.removeEventListener("change", onThemeChange);
      cy?.destroy();
      cy = undefined;
      root.remove();
      onDestroy();
    },
    fit(): void {
      ensureAlive();
      fitReadable();
    },
    runLayout(name?: LayoutName): void {
      ensureAlive();
      if (name) {
        currentLayout = name;
        dom.layout.value = name;
      }
      runLayout();
    },
    async exportPng(): Promise<Blob> {
      ensureAlive();
      if (!cy || cy.elements().empty()) {
        throw new Error(exploration.isExploring()
          ? "Nothing is drawn yet: choose a starting element in the triples view."
          : "The ontology graph is not ready.");
      }
      const dataUrl = cy.png({ full: true, scale: 2, bg: dark ? "#1e1e1e" : "#ffffff" });
      return dataUrlToBlob(dataUrl);
    },
    explore(iri: string): boolean {
      ensureAlive();
      if (status !== "ready" || typeof iri !== "string") return false;
      // Already exploring: patch the drawing like a pick on screen, so the cards
      // the new root keeps stay put. Otherwise switch views and draw afresh.
      const patch = exploration.isExploring() && cy !== undefined;
      if (!exploration.goTo(iri, "step")) return false;
      // The host asked, not the reader: keep the narrow sheet off the drawing.
      sheet.collapse();
      if (patch) {
        drawExplorationNow(false);
        selectOnCanvas(exploration.selectedId());
        exploration.refreshChrome();
      } else {
        currentView = "triples";
        clearInspector();
        renderGraph();
        updateViewButtons();
      }
      updateStats();
      return true;
    },
  };

  function ensureAlive(): void {
    if (destroyed) throw new Error("This Ontology Viewer instance has been destroyed.");
  }

  function renderSource(turtle: string): void {
    status = "loading";
    currentError = undefined;
    const parsed = parseTurtle(turtle, options.baseIri ?? options.baseIRI ?? doc.baseURI);
    if (parsed.errors.length > 0) {
      const first = parsed.errors[0];
      showFailure({ ...first, cause: first.message });
      return;
    }

    schema = buildSchemaModel(parsed.quads, labelLanguage);
    graph = buildGraphModel(parsed.quads, labelLanguage);
    exploration.setGraph(graph);
    if (startIri !== undefined && graph.nodes.length > 0) {
      // Only roots the exploration: the view and the mode stay as configured,
      // and a document without it shows the start list as usual.
      exploration.goTo(startIri, "seed");
      startIri = undefined;
    }
    if (schema.isEmpty && graph.nodes.length === 0) {
      status = "empty";
      currentError = undefined;
      destroyCy();
      setUiAvailable(false);
      dom.exploration.startOverlay.hidden = true;
      showMessage(messages.emptyOntology, "status");
      updateStats();
      return;
    }

    if (currentView === "schema" && schema.isEmpty) currentView = "triples";
    // Ready even when the Explore mode draws nothing until a root is chosen:
    // the start list is the content then, not an empty document.
    status = "ready";
    setUiAvailable(true);
    clearMessage();
    clearInspector();
    renderGraph();
    updateStats();
    updateViewButtons();
    queueMicrotask(() => {
      if (!destroyed && status === "ready") options.onReady?.(instance);
    });
  }

  function showFailure(error: OntologyViewerError): void {
    status = "error";
    currentError = error;
    destroyCy();
    setUiAvailable(false);
    dom.exploration.startOverlay.hidden = true;
    const text = messages.parseError
      .replace("{line}", String(error.line ?? "?"))
      .replace("{col}", String(error.column ?? "?"))
      .replace("{msg}", error.message);
    showMessage(text, "alert");
    queueMicrotask(() => {
      if (!destroyed && currentError === error) options.onError?.(error, instance);
    });
  }

  function renderGraph(): void {
    destroyCy();
    focusedId = undefined;
    const view = effectiveView();
    const exploring = exploration.isExploring();
    // A new canvas starts with nothing selected, except the explored node.
    reportSelection(exploring ? exploration.selectedId() : undefined);
    const elements = view === "schema" ? schemaElements(schema) : exploring ? [] : allTriplesElements(graph);
    cy = cytoscape({
      container: dom.graph,
      elements,
      style: view === "schema" ? schemaStyles(dark) : triplesStyles(dark),
      layout: { name: "preset" },
      minZoom: 0.35,
      maxZoom: 2.5,
    });
    bindGraphEvents(cy, view);
    // The canvas takes focus in the Explore mode so Enter and Backspace work.
    if (exploring) {
      dom.graph.tabIndex = 0;
      dom.graph.setAttribute("role", "group");
      dom.graph.setAttribute("aria-label", messages.explorationCanvas);
    } else {
      dom.graph.removeAttribute("tabindex");
      dom.graph.removeAttribute("role");
      dom.graph.removeAttribute("aria-label");
    }

    if (exploring) {
      drawExplorationNow(true);
      selectOnCanvas(exploration.selectedId());
    } else if (restoreLayout(cy, layoutNamespace())) {
      cy.layout({ name: "preset", fit: false }).run();
      fitReadable(false);
    } else {
      runLayout();
    }
    showZoom(dom.zoomLabel, messages, cy.zoom());
    updateExportAvailability();
  }

  /** Draws the exploration's current view; see explore/explorationDrawing.ts. */
  function drawExplorationNow(isInitial: boolean): void {
    if (!cy) return;
    const core = cy;
    drawExploration(core, isInitial, {
      view: exploration.view(),
      groupLabel: messages.explorationGroup,
      savedPositions: () => savedPositions("explore"),
      fitReadable: (elements, padding) => fitTo(core, elements, padding),
      persistPositions: schedulePersist,
    });
    updateStats();
    updateExportAvailability();
  }

  /**
   * Keeps the canvas selection on the node the Inspector lists, so Enter
   * expands it. A sync, not a new selection: it does not rebuild the
   * Inspector, and leaves `onSelectionChange` to `reportSelection`.
   */
  function selectOnCanvas(id: string | undefined): void {
    if (!cy) return;
    const selected = cy.elements(":selected");
    if (id ? selected.length === 1 && selected.first().id() === id : selected.empty()) return;
    syncingSelection = true;
    try {
      selected.unselect();
      if (id) cy.getElementById(id).select();
    } finally {
      syncingSelection = false;
    }
  }

  /**
   * Calls `onSelectionChange` once per change, whichever control made it:
   * the canvas, the start or connections list, search, Back, or a redraw.
   * "+N" groups are placeholders, never reported.
   */
  function reportSelection(id: string | undefined): void {
    const next = id?.startsWith(GROUP_ID_PREFIX) ? undefined : id;
    if (next === reportedSelection) return;
    reportedSelection = next;
    options.onSelectionChange?.(next);
  }

  function bindGraphEvents(core: cytoscape.Core, view: ViewMode): void {
    core.on("select", "node", (event) => {
      const id = event.target.id() as string;
      if (syncingSelection || id.startsWith(GROUP_ID_PREFIX)) return;
      sheet.open();
      // The exploration reports its own selection changes (onSelectionChange above).
      if (exploration.isExploring()) return exploration.select(id);
      updateInspectorForNode(id, view);
      reportSelection(id);
      revealAboveSheet(id);
    });
    core.on("select", "edge", (event) => {
      if (exploration.isExploring()) return;
      sheet.open();
      updateInspectorForRelation(event.target.id(), view);
      reportSelection(event.target.id());
    });
    core.on("tap", "node", (event) => {
      if (!exploration.isExploring()) return;
      const id = event.target.id() as string;
      dom.graph.focus({ preventScroll: true });
      // Open before expanding, so the fit after the redraw leaves room for the sheet.
      if (!id.startsWith(GROUP_ID_PREFIX)) {
        sheet.open();
        exploration.select(id);
      }
      exploration.expand(id);
      revealAboveSheet(id);
    });
    core.on("tap", (event) => {
      if (event.target !== core) return;
      core.elements().unselect();
      clearFocus();
      if (exploration.isExploring()) return exploration.select(undefined);
      clearInspector();
      reportSelection(undefined);
    });
    core.on("dbltap", "node", (event) => {
      // In the Explore mode a click already expands; focus would fight it.
      if (!exploration.isExploring()) toggleFocus(event.target.id());
    });
    core.on("dragfree", "node", schedulePersist);
    core.on("zoom", () => {
      showZoom(dom.zoomLabel, messages, core.zoom());
      schedulePersist();
    });
    core.on("pan", schedulePersist);
  }

  function effectiveView(): ViewMode {
    return currentView === "schema" && schema.isEmpty ? "triples" : currentView;
  }

  /** Where node positions of the drawing on screen are saved. */
  function layoutNamespace(): LayoutNamespace {
    const view = effectiveView();
    return view === "triples" && exploration.isExploring() ? "explore" : view;
  }

  function runLayout(): void {
    if (!cy || cy.elements().empty()) return;
    cy.one("layoutstop", () => {
      fitReadable();
      schedulePersist();
    });
    cy.layout(layoutOptions(currentLayout, exploration.isExploring())).run();
  }

  /** Fits the whole drawing at a readable zoom; `recalculate: false` keeps a restored viewport, only raising an unreadable zoom. */
  function fitReadable(recalculate = true): void {
    if (!cy || cy.elements().empty()) return;
    if (recalculate) return fitTo(cy, cy.elements(), FIT_PADDING);
    const readable = readableFitZoom(cy.zoom(), cy.nodes().length);
    if (readable > cy.zoom()) {
      cy.zoom(readable);
      cy.center(cy.elements());
    }
  }

  /**
   * Fits `elements` into the part of the canvas the narrow Inspector sheet
   * does not cover. `readable` raises the zoom to the readable floor.
   */
  function fitTo(core: cytoscape.Core, elements: cytoscape.CollectionReturnValue, padding: number, readable = true): void {
    if (elements.empty()) return;
    core.viewport(fitViewportFor(core, elements, padding, readable));
    const selected = core.nodes(":selected").first();
    if (selected.nonempty()) revealAboveSheet(selected.id());
  }

  /** Pans a selected card into the part of the canvas the narrow Inspector sheet leaves; the zoom stays. */
  function revealAboveSheet(id: string): void {
    const node = cy?.getElementById(id);
    if (!cy || !node || node.empty()) return;
    const cover = sheet.cover();
    if (cover === 0) return;
    const box = node.renderedBoundingBox();
    const dy = revealOffset({ top: box.y1, bottom: box.y2 }, cy.height() - cover, REVEAL_PADDING);
    if (dy !== 0) cy.panBy({ x: 0, y: dy });
  }

  function fitViewportFor(core: cytoscape.Core, elements: cytoscape.CollectionReturnValue, padding: number, readable = true) {
    return fitViewport({
      box: elements.boundingBox(),
      width: core.width(),
      height: core.height(),
      padding,
      coverBottom: sheet.cover(),
      nodeCount: core.nodes().length,
      readable,
    });
  }

  function savedPositions(namespace: LayoutNamespace): Readonly<Record<string, Position>> {
    if (!options.storageKey) return {};
    return loadLayout(layoutStorageKey(options.storageKey, namespace))?.positions ?? {};
  }

  function restoreLayout(core: cytoscape.Core, namespace: LayoutNamespace): boolean {
    if (!options.storageKey) return false;
    const saved = loadLayout(layoutStorageKey(options.storageKey, namespace));
    if (!saved) return false;
    let restored = 0;
    for (const [id, position] of Object.entries(saved.positions)) {
      const node = core.getElementById(id);
      if (node.nonempty()) {
        node.position(position);
        restored += 1;
      }
    }
    if (restored === 0) return false;
    core.zoom(saved.zoom);
    core.pan(saved.pan);
    return true;
  }

  function schedulePersist(): void {
    if (!options.storageKey || !cy || destroyed) return;
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(persistNow, PERSIST_DELAY_MS);
  }

  function persistNow(): void {
    if (!cy || !options.storageKey || destroyed) return;
    const namespace = layoutNamespace();
    // The Explore mode draws a different part of the graph at each step, so
    // its positions accumulate: a node walked to earlier keeps its place.
    // Only nodes this document can draw are kept, so the saved layout stays
    // bounded by the document instead of growing with every page it saw.
    const positions: Record<string, Position> = Object.create(null) as Record<string, Position>;
    if (namespace === "explore") {
      for (const [id, position] of Object.entries(savedPositions(namespace))) {
        if (exploration.isExplorable(id)) positions[id] = position;
      }
    }
    cy.nodes().forEach((node) => {
      if (!node.id().startsWith(GROUP_ID_PREFIX)) positions[node.id()] = { ...node.position() };
    });
    saveLayout(layoutStorageKey(options.storageKey, namespace), { positions, zoom: cy.zoom(), pan: { ...cy.pan() } });
  }

  function toggleFocus(id: string): void {
    if (!cy) return;
    if (focusedId === id) {
      clearFocus();
      return;
    }
    focusedId = id;
    const node = cy.getElementById(id);
    cy.elements().removeClass("dimmed");
    cy.elements().not(node.closedNeighborhood()).addClass("dimmed");
    fitTo(cy, node.closedNeighborhood(), FOCUS_PADDING, false);
  }

  function clearFocus(): void {
    focusedId = undefined;
    cy?.elements().removeClass("dimmed");
  }

  function destroyCy(): void {
    cy?.destroy();
    cy = undefined;
    dom.graph.replaceChildren();
  }

  function setUiAvailable(available: boolean): void {
    dom.toolbar.hidden = !available;
    dom.graph.hidden = !available;
    dom.inspector.hidden = !available;
    dom.stats.hidden = !available;
    dom.legend.hidden = !available;
  }

  function showMessage(text: string, role: "alert" | "status"): void {
    dom.message.replaceChildren();
    const paragraph = doc.createElement("p");
    paragraph.textContent = text;
    dom.message.appendChild(paragraph);
    dom.message.className = role === "alert" ? "ov-message ov-error" : "ov-message ov-empty";
    dom.message.setAttribute("role", role);
    dom.message.hidden = false;
  }

  function clearMessage(): void {
    dom.message.hidden = true;
    dom.message.removeAttribute("role");
    dom.message.className = "ov-message";
    dom.message.replaceChildren();
  }

  function updateViewButtons(): void {
    dom.schemaButton.classList.toggle("active", currentView === "schema");
    dom.triplesButton.classList.toggle("active", currentView === "triples");
    dom.schemaButton.setAttribute("aria-pressed", String(currentView === "schema"));
    dom.triplesButton.setAttribute("aria-pressed", String(currentView === "triples"));
    searchBox.setView(effectiveView());
    exploration.refreshChrome();
  }

  function updateStats(): void {
    const base = `${messages.entities}: ${schema.entities.length} · ${messages.relations}: ${schema.relations.length} · ${messages.triples}: ${graph.edges.length}`;
    if (status !== "ready" || !exploration.isExploring()) {
      dom.stats.textContent = base;
      return;
    }
    const explored = messages.explorationStatus
      .replace("{0}", String(exploration.view().nodes.length))
      .replace("{1}", String(exploration.explorableCount()));
    dom.stats.textContent = `${base} · ${explored}`;
  }

  function updateExportAvailability(): void {
    dom.exportButton.disabled = !cy || cy.elements().empty();
  }

  /** Empties the Inspector, keeping its close button. Opening it is for the reader's own actions. */
  function resetInspector(): void {
    dom.inspector.replaceChildren();
    dom.inspector.appendChild(button(doc, messages.close, "ov-inspector-close", "×"));
  }

  function clearInspector(): void {
    resetInspector();
    const empty = element(doc, "p", "ov-inspector-empty");
    empty.textContent = messages.inspector;
    dom.inspector.appendChild(empty);
  }

  function updateInspectorForNode(id: string, view: ViewMode): void {
    resetInspector();
    if (view === "schema") {
      const entity = schema.entities.find((candidate) => candidate.id === id);
      if (!entity) return clearInspector();
      renderEntityInspector(doc, dom.inspector, entity, schema, messages);
      return;
    }
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (!node) return clearInspector();
    renderTripleNodeInspector(doc, dom.inspector, node, messages, options.linkIris ? iriLink(doc, node, messages) : undefined);
  }

  function updateInspectorForRelation(id: string, view: ViewMode): void {
    resetInspector();
    if (view === "schema") {
      const relation = schema.relations.find((candidate) => candidate.id === id);
      if (!relation) return clearInspector();
      renderRelationInspector(doc, dom.inspector, relation, schema, messages);
      return;
    }
    const edge = graph.edges.find((candidate) => candidate.id === id);
    if (!edge) return clearInspector();
    renderTripleEdgeInspector(doc, dom.inspector, edge);
  }

  /**
   * Explore: roots the result (or its property, or its class). Otherwise
   * selects it on the canvas, fits its neighborhood, and dims the rest.
   */
  function selectSearchResult(result: SearchResult): void {
    if (!cy) return;
    sheet.open();
    const candidates = [result.id, result.iri, result.ownerId].filter((id): id is string => Boolean(id));
    if (exploration.isExploring()) {
      exploration.rootFromSearch(candidates, result.label);
      return;
    }
    // The schema view draws a property on its class; the triples view draws it.
    const ordered = effectiveView() === "schema" && result.ownerId ? [result.ownerId] : candidates;
    const core = cy;
    const target = ordered.map((id) => core.getElementById(id)).find((found) => found.nonempty());
    if (!target) return;
    cy.elements().unselect();
    target.select();
    cy.elements().removeClass("dimmed");
    // A schema relation is an edge; in the triples view it is its property's node.
    const neighborhood = target.isEdge()
      ? (target as cytoscape.EdgeSingular).connectedNodes().union(target)
      : (target as cytoscape.NodeSingular).closedNeighborhood();
    cy.elements().not(neighborhood).addClass("dimmed");
    fitTo(cy, neighborhood, FOCUS_PADDING, false);
  }

  /**
   * Keys for the Explore mode, heard on this viewer's root only, so several
   * viewers on one page and the host page's own shortcuts stay independent.
   * Enter on the diagram expands the selected node; Backspace or Alt+Left
   * goes back; Escape closes a start list opened over a drawing. Nothing acts
   * while typing, and shortcuts with Ctrl, Meta or Shift are left alone.
   */
  function onKeyDown(event: KeyboardEvent): void {
    if (!exploration.isExploring() || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "Escape") {
      // Escape in the toolbar search only closes its own dropdown.
      if (event.target !== dom.search && exploration.closeStart()) event.preventDefault();
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (event.key === "Enter" && isExpandTarget(event.target)) {
      const selected = cy?.nodes(":selected").first();
      if (selected && selected.nonempty()) {
        exploration.expand(selected.id());
        event.preventDefault();
      }
      return;
    }
    if ((event.key === "Backspace" && !event.altKey) || (event.altKey && event.key === "ArrowLeft")) {
      exploration.back();
      event.preventDefault();
    }
  }

  /** The diagram, or the Connections heading that keeps focus after a list step. */
  function isExpandTarget(target: EventTarget | null): boolean {
    if (target === dom.graph) return true;
    const node = target as { classList?: DOMTokenList } | null;
    return Boolean(node?.classList?.contains("ov-exploration-title") && dom.inspector.contains(target as Node));
  }

  function downloadPng(): void {
    void instance.exportPng().then((blob) => {
      const url = URL.createObjectURL(blob);
      const link = doc.createElement("a");
      link.href = url;
      link.download = "ontology-diagram.png";
      link.click();
      // Allow the browser to initiate the download before revoking the URL.
      // A zero-delay revoke can race with slow navigation in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }).catch((cause: unknown) => {
      showFailure({ message: cause instanceof Error ? cause.message : String(cause), cause });
    });
  }

  function onThemeChange(): void {
    const nextDark = isDarkTheme("auto");
    if (nextDark === dark) return;
    dark = nextDark;
    applyTheme(root, dark);
    if (status === "ready") renderGraph();
  }

  function switchView(next: ViewMode): void {
    if (currentView === next || (next === "schema" && schema.isEmpty)) return;
    currentView = next;
    clearInspector();
    renderGraph();
    updateViewButtons();
    updateStats();
  }

  dom.schemaButton.addEventListener("click", () => switchView("schema"), { signal });
  dom.triplesButton.addEventListener("click", () => switchView("triples"), { signal });
  root.addEventListener("keydown", onKeyDown, { signal });
  root.querySelector<HTMLButtonElement>(".ov-btn-zoom-in")?.addEventListener("click", () => cy?.zoom(zoomStep(cy.zoom(), "in")), { signal });
  root.querySelector<HTMLButtonElement>(".ov-btn-zoom-out")?.addEventListener("click", () => cy?.zoom(zoomStep(cy.zoom(), "out")), { signal });
  dom.zoomLabel.addEventListener("click", () => {
    cy?.zoom(DEFAULT_ZOOM);
    cy?.center();
  }, { signal });
  root.querySelector<HTMLButtonElement>(".ov-btn-fit")?.addEventListener("click", () => fitReadable(), { signal });
  root.querySelector<HTMLButtonElement>(".ov-btn-layout")?.addEventListener("click", () => runLayout(), { signal });
  dom.exportButton.addEventListener("click", downloadPng, { signal });
  root.addEventListener("click", (event) => {
    const target = event.target;
    // Closing only hides the sheet: the diagram stays where it is.
    if (target instanceof Element && target.closest(".ov-inspector-close")) sheet.collapse();
  }, { signal });
  dom.layout.addEventListener("change", () => {
    currentLayout = dom.layout.value === "dagre" ? "dagre" : "fcose";
    runLayout();
  }, { signal });

  const mediaQuery = options.theme === "auto" && typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : undefined;
  mediaQuery?.addEventListener("change", onThemeChange);

  let wasZeroSize = true;
  const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver((entries) => {
    const box = entries[0]?.contentRect;
    if (!box) return;
    root.dataset.compact = String(box.width < 760);
    cy?.resize();
    const isZero = box.width === 0 || box.height === 0;
    if (wasZeroSize && !isZero) fitReadable();
    wasZeroSize = isZero;
  });
  resizeObserver?.observe(root);

  clearInspector();
  renderSource(initialTurtle);
  return instance;
}

/**
 * By tag name rather than `instanceof`: the viewer may live in another
 * document (an iframe), whose elements are not this window's HTMLElement.
 */
function isTypingTarget(target: EventTarget | null): boolean {
  const node = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!node || typeof node.tagName !== "string") return false;
  return node.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName.toUpperCase());
}

function applyTheme(root: HTMLElement, dark: boolean): void {
  root.classList.toggle("ov-dark", dark);
  root.classList.toggle("ov-light", !dark);
  root.dataset.theme = dark ? "dark" : "light";
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Cytoscape returned an invalid PNG data URL.");
  const mime = match[1] || "image/png";
  const bytes = match[2] ? atob(match[3]) : decodeURIComponent(match[3]);
  const array = Uint8Array.from(bytes, (character) => character.charCodeAt(0));
  return new Blob([array], { type: mime });
}

function ensureCytoscapeStyleMarker(doc: Document): void {
  // Cytoscape 3.30.4 checks only this id before injecting its fixed inline
  // style. The equivalent rule ships in ontologyviewer.css.
  if (doc.getElementById("__________cytoscape_stylesheet")) return;
  const marker = doc.createElement("meta");
  marker.id = "__________cytoscape_stylesheet";
  marker.setAttribute("data-ontologyviewer-cytoscape-style", "external");
  (doc.head ?? doc.documentElement).prepend(marker);
}
