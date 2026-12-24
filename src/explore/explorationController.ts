import type { Messages } from "../locale";
import type { OntologyGraph } from "../rdf/graphModel";
import type { TriplesMode, ViewMode } from "../types";
import type { ExplorationDom } from "../ui/dom";
import {
  buildExplorationIndex,
  EMPTY_VIEW,
  explorationCandidates,
  exploreView,
  neighborGroups,
  type ExplorationIndex,
  type ExploredNode,
  type ExploredView,
} from "./exploreTriples";
import {
  emptySession,
  expandNode,
  GROUP_ID_PREFIX,
  pruneSession,
  setExplorationRoot,
  stepBackExploration,
  type ExplorationOutcome,
  type ExplorationSession,
} from "./exploration";
import { renderConnections, renderExplorationStart } from "./explorationPanels";

/** How many roots the start list offers before the filter narrows it. */
const MAX_CANDIDATES = 40;

export interface ExplorationControllerDeps {
  elements: ExplorationDom;
  messages: Messages;
  initialMode: TriplesMode;
  /** The view on screen (the schema view falls back to triples when empty). */
  getRenderedView: () => ViewMode;
  inspector: HTMLElement;
  /** Empties the Inspector (keeping its close button) and shows it. */
  resetInspector: () => void;
  /** The mode or the schema-statements switch changed: redraw from scratch. */
  onModeChange: () => void;
  /** The exploration moved (root, expansion, back): patch the drawing. */
  onExplorationChange: () => void;
  /** The node whose connections the Inspector lists changed, by any control. */
  onSelectionChange?: (id: string | undefined) => void;
  /** The `linkIris` link for an element, when the option is on. */
  linkFor?: (node: ExploredNode) => HTMLElement | undefined;
  /** The reader picked from the start or connections list (before the drawing moves). */
  onReaderPick?: () => void;
}

export interface ExplorationController {
  /** Wires the toolbar controls; they stop listening when `signal` aborts. */
  install: (signal: AbortSignal) => void;
  setGraph: (graph: OntologyGraph) => void;
  triplesMode: () => TriplesMode;
  isExploring: () => boolean;
  /** How many elements the exploration could draw in this document. */
  explorableCount: () => number;
  /** Whether the exploration could draw `id` in this document. */
  isExplorable: (id: string) => boolean;
  view: () => ExploredView;
  select: (id: string | undefined) => void;
  /** The node whose connections the Inspector lists. */
  selectedId: () => string | undefined;
  pickRoot: (id: string) => void;
  /**
   * Roots the exploration at `id` from outside the toolbar, without drawing:
   * the viewer redraws once afterwards. `seed` (`startIri`) leaves the mode
   * alone and no Back step; `step` (`explore()`) switches to the Explore mode
   * and is undone by Back like a pick on screen. False, changing nothing,
   * when `id` cannot be drawn.
   */
  goTo: (id: string, how: "seed" | "step") => boolean;
  /** A toolbar search hit: roots the first of `ids` that can be explored, or opens the start list filtered by `label`. */
  rootFromSearch: (ids: readonly string[], label: string) => void;
  /** Whether `id` can be the starting element. */
  canRoot: (id: string) => boolean;
  expand: (id: string) => void;
  back: () => void;
  /** Closes the start list opened over a drawing; true when there was one to close. */
  closeStart: () => boolean;
  /** Shows or hides the toolbar controls and the start list, and refills the Inspector. */
  refreshChrome: () => void;
}

/**
 * Owns the triples view's exploration: the drawing mode, the schema-statements
 * switch, the session with its history, and the start and connections lists.
 * The viewer only draws what `view()` returns.
 */
export function createExplorationController(deps: ExplorationControllerDeps): ExplorationController {
  const el = deps.elements;
  const { messages } = deps;
  let triplesMode: TriplesMode = deps.initialMode;
  let showSchemaStatements = false;
  let session: ExplorationSession = emptySession();
  let graph: OntologyGraph = { nodes: [], edges: [] };
  let index: ExplorationIndex = buildExplorationIndex(graph, { showSchemaStatements });
  let currentView: ExploredView = EMPTY_VIEW;
  let selectedId: string | undefined;
  let query = "";
  /** The start list opened over a drawing; it changes nothing until a root is picked. */
  let startOpen = false;

  const context = () => ({ view: deps.getRenderedView(), triplesMode });

  /** Every change of the selected node goes through here, so it is reported once. */
  const setSelected = (id: string | undefined): void => {
    if (id === selectedId) return;
    selectedId = id;
    deps.onSelectionChange?.(id);
  };
  /** `id` if the drawing shows it, else nothing: a selection must be on screen. */
  const drawnOrNothing = (id: string | undefined): string | undefined =>
    id && currentView.nodes.some((n) => n.id === id) ? id : undefined;
  const isExploring = (): boolean => deps.getRenderedView() === "triples" && triplesMode === "explore";

  const reindex = (): void => {
    index = buildExplorationIndex(graph, { showSchemaStatements });
    currentView = exploreView(index, session.current);
    setSelected(drawnOrNothing(selectedId));
  };

  /**
   * Moves to the outcome's state. `nextSelected` is the node the step selects
   * (a new root); the selection changes once, straight to it, so a host is
   * not told "nothing" in between.
   */
  const apply = (outcome: ExplorationOutcome, nextSelected = selectedId): void => {
    if (!outcome.ok || outcome.session === session) return;
    session = outcome.session;
    currentView = exploreView(index, session.current);
    setSelected(drawnOrNothing(nextSelected));
    deps.onExplorationChange();
    refreshChrome();
  };

  /**
   * The list is rebuilt after each step, which drops the focused button. Put
   * focus on the selected node's heading so a keyboard user carries on from
   * the list instead of the top of the page.
   */
  const focusList = (): void => {
    deps.inspector.querySelector<HTMLElement>(".ov-exploration-title")?.focus({ preventScroll: true });
  };

  const pickRoot = (id: string): void => {
    const outcome = setExplorationRoot(session, context(), id, (candidate) => index.nodes.has(candidate));
    if (!outcome.ok) return;
    startOpen = false;
    if (outcome.session === session) {
      // Same root, nothing to undo: still bring the canvas selection along.
      setSelected(id);
      deps.onExplorationChange();
    } else {
      apply(outcome, id);
    }
    refreshChrome();
  };

  const pickRootFromList = (id: string): void => {
    deps.onReaderPick?.();
    pickRoot(id);
    focusList();
  };

  const expand = (id: string): void => {
    // A node with nothing behind it has nothing to add: skip, so clicking it
    // to read its connections leaves no empty step for Back.
    const node = currentView.nodes.find((n) => n.id === id);
    if (node && node.hiddenNeighborCount === 0) return;
    const drawn = (candidate: string): boolean =>
      currentView.nodes.some((n) => n.id === candidate) || currentView.groups.some((g) => g.id === candidate);
    apply(expandNode(session, context(), id, drawn));
  };

  /** Expanding from the connections list also selects the node, so its list follows. */
  const expandFromList = (id: string): void => {
    deps.onReaderPick?.();
    if (!id.startsWith(GROUP_ID_PREFIX)) setSelected(id);
    expand(id);
    renderSide();
    focusList();
  };

  const renderStart = (): void => {
    renderExplorationStart(
      el.startOverlay,
      messages,
      { query, candidates: explorationCandidates(index, query, MAX_CANDIDATES) },
      {
        onQuery: (next) => {
          query = next;
          renderStart();
        },
        onPickRoot: pickRootFromList,
      },
    );
  };

  const renderSide = (): void => {
    deps.resetInspector();
    const container = deps.inspector;
    const heading = container.ownerDocument.createElement("h4");
    heading.className = "ov-inspector-section";
    heading.textContent = messages.explorationConnectionsTitle;
    container.appendChild(heading);
    const node = currentView.nodes.find((n) => n.id === selectedId);
    renderConnections(
      container,
      messages,
      node,
      node ? neighborGroups(index, node.id) : [],
      { onPickRoot: pickRootFromList, onExpand: expandFromList, linkFor: deps.linkFor },
      {
        neighbor: (id) => currentView.nodes.find((n) => n.id === id),
        collapsedCount: (id) => currentView.groups.find((g) => g.id === id)?.count ?? 0,
      },
    );
  };

  function refreshChrome(): void {
    const inTriples = deps.getRenderedView() === "triples";
    const exploring = isExploring();
    el.modeGroup.hidden = !inTriples;
    el.exploreButton.classList.toggle("active", triplesMode === "explore");
    el.allButton.classList.toggle("active", triplesMode === "all");
    el.exploreButton.setAttribute("aria-pressed", String(triplesMode === "explore"));
    el.allButton.setAttribute("aria-pressed", String(triplesMode === "all"));
    el.backButton.hidden = !exploring;
    el.backButton.disabled = session.history.length === 0;
    el.startButton.hidden = !exploring || currentView.nodes.length === 0;
    el.startButton.setAttribute("aria-pressed", String(startOpen));
    el.schemaToggle.hidden = !exploring;
    el.schemaCheckbox.checked = showSchemaStatements;
    const showStart = exploring && (startOpen || currentView.nodes.length === 0);
    const wasHidden = el.startOverlay.hidden;
    el.startOverlay.hidden = !showStart;
    if (showStart) {
      renderStart();
      // Only when the reader asked for the list: an embed must not take focus
      // from the page on load just because nothing is drawn yet.
      if (wasHidden && startOpen) el.startOverlay.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }
    if (exploring) renderSide();
  }

  const setMode = (mode: TriplesMode): void => {
    if (mode === triplesMode) return;
    triplesMode = mode;
    // Leaving the Explore mode clears the selection; returning finds none,
    // except a startIri root seeded while another mode was on screen.
    setSelected(mode === "explore" ? drawnOrNothing(selectedId) : undefined);
    startOpen = false;
    deps.onModeChange();
    refreshChrome();
  };

  return {
    install(signal: AbortSignal): void {
      el.exploreButton.addEventListener("click", () => setMode("explore"), { signal });
      el.allButton.addEventListener("click", () => setMode("all"), { signal });
      el.backButton.addEventListener("click", () => apply(stepBackExploration(session)), { signal });
      el.startButton.addEventListener("click", () => {
        startOpen = !startOpen;
        refreshChrome();
      }, { signal });
      el.schemaCheckbox.addEventListener("change", () => {
        showSchemaStatements = el.schemaCheckbox.checked;
        reindex();
        deps.onModeChange();
        refreshChrome();
      }, { signal });
    },
    setGraph(next: OntologyGraph): void {
      graph = next;
      index = buildExplorationIndex(graph, { showSchemaStatements });
      session = pruneSession(session, (id) => index.nodes.has(id));
      reindex();
    },
    triplesMode: () => triplesMode,
    isExploring,
    explorableCount: () => index.nodes.size,
    isExplorable: (id) => index.nodes.has(id),
    view: () => currentView,
    select(id: string | undefined): void {
      setSelected(id);
      if (isExploring()) renderSide();
    },
    selectedId: () => selectedId,
    pickRoot,
    goTo(id: string, how: "seed" | "step"): boolean {
      if (!index.nodes.has(id)) return false;
      if (how === "step") triplesMode = "explore";
      startOpen = false;
      const root = { rootId: id, expandedIds: [], revealedGroupIds: [] };
      if (how === "seed") {
        session = { current: root, history: [] };
      } else {
        const outcome = setExplorationRoot(session, { view: "triples", triplesMode }, id, (candidate) => index.nodes.has(candidate));
        if (outcome.ok) session = outcome.session;
      }
      currentView = exploreView(index, session.current);
      setSelected(id);
      return true;
    },
    canRoot: (id: string) => index.nodes.has(id),
    rootFromSearch(ids: readonly string[], label: string): void {
      const target = ids.find((id) => index.nodes.has(id));
      if (target) {
        pickRoot(target);
        return;
      }
      query = label;
      startOpen = true;
      refreshChrome();
    },
    expand,
    back: () => apply(stepBackExploration(session)),
    closeStart(): boolean {
      if (!startOpen) return false;
      startOpen = false;
      refreshChrome();
      return true;
    },
    refreshChrome,
  };
}
