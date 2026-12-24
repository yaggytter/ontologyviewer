import type cytoscape from "cytoscape";
import type { ExploredView } from "./exploreTriples";
import { anchorsForNewNodes, explorationElements, ringPositions, ringRadius } from "./explorationElements";
import { layoutOptions } from "../graphStyles";

/**
 * Puts the triples exploration on the canvas. The viewer supplies only what
 * it owns: saved positions, the readable fit, and where positions are saved.
 */
export interface ExplorationDrawingDeps {
  view: ExploredView;
  /** Template with `{0}` for the count and `{1}` for the predicate. */
  groupLabel: string;
  /** Positions saved for the Explore mode, by node id. */
  savedPositions: () => Readonly<Record<string, cytoscape.Position>>;
  fitReadable: (elements: cytoscape.CollectionReturnValue, padding: number) => void;
  /** Saves every node's position in the "explore" namespace. */
  persistPositions: () => void;
}

/** Half of a card's larger side. */
function cardReach(node: cytoscape.NodeSingular): number {
  return Math.max(node.width(), node.height()) / 2;
}

/**
 * Whether `node`, put at `position`, would all but cover `other`: one card's
 * middle inside the other. Cards that merely touch or overlap at the edges,
 * as a reader may arrange them, do not count.
 */
function coincides(node: cytoscape.NodeSingular, position: cytoscape.Position, other: cytoscape.NodeSingular): boolean {
  const at = other.position();
  const halfWidth = Math.max(node.width(), other.width(), MIN_CARD_SIZE) / 2;
  const halfHeight = Math.max(node.height(), other.height(), MIN_CARD_SIZE) / 2;
  return Math.abs(position.x - at.x) < halfWidth && Math.abs(position.y - at.y) < halfHeight;
}

/** Floor for a card's size when telling coinciding cards apart, for nodes not measured yet. */
const MIN_CARD_SIZE = 20;
/** Turns tried per ring size, and ring sizes tried, before giving up on a free ring. */
const RING_TURNS = 4;
const RING_SIZES = 3;
const RING_GROWTH = 0.5;

/**
 * Ring positions for `nodes` around `center` where none lands on a placed
 * card: the ring is turned by a fraction of a slot, then enlarged, until it
 * is free. Falls back to the plain ring.
 */
function freeRing(center: cytoscape.Position, nodes: readonly cytoscape.NodeSingular[], radius: number, placed: readonly cytoscape.NodeSingular[]): cytoscape.Position[] {
  const slot = (2 * Math.PI) / Math.max(nodes.length, 1);
  for (let size = 0; size < RING_SIZES; size++) {
    for (let turn = 0; turn < RING_TURNS; turn++) {
      const positions = ringPositions(center, nodes.length, radius * (1 + size * RING_GROWTH), (slot * turn) / RING_TURNS);
      const isFree = positions.every((position, i) => !placed.some((other) => coincides(nodes[i], position, other)));
      if (isFree) return positions;
    }
  }
  return ringPositions(center, nodes.length, radius);
}

/**
 * Places every node that has no position yet: where the reader left it
 * before (saved per page in the "explore" namespace), or on a ring around the
 * placed node it hangs off, level by level outward. The rings are sized from
 * the cards, so neighbors do not land on each other. Returns the ids it put
 * on rings.
 */
function placeOnRings(
  instance: cytoscape.Core,
  elements: readonly cytoscape.ElementDefinition[],
  placedIds: Set<string>,
  deps: ExplorationDrawingDeps,
): Set<string> {
  const nodesById = new Map<string, cytoscape.NodeSingular>();
  instance.nodes().forEach((node) => {
    nodesById.set(node.id(), node);
  });
  const saved = deps.savedPositions();
  for (const [id, node] of nodesById) {
    const position = Object.hasOwn(saved, id) ? saved[id] : undefined;
    if (placedIds.has(id) || !position) continue;
    // Saved positions from separate drawings can coincide; such a card goes on a ring instead.
    const taken = [...placedIds].some((placedId) => {
      const other = nodesById.get(placedId);
      return other !== undefined && coincides(node, position, other);
    });
    if (taken) continue;
    node.position({ ...position });
    placedIds.add(id);
  }

  const ringed = new Set<string>();
  for (;;) {
    const anchors = anchorsForNewNodes(elements, placedIds);
    if (anchors.size === 0) break;
    const byAnchor = new Map<string, cytoscape.NodeSingular[]>();
    anchors.forEach((anchorId, id) => {
      const node = nodesById.get(id);
      if (node) byAnchor.set(anchorId, [...(byAnchor.get(anchorId) ?? []), node]);
    });
    byAnchor.forEach((nodes, anchorId) => {
      const anchor = nodesById.get(anchorId);
      if (!anchor) return;
      const radius = ringRadius(cardReach(anchor), nodes.map(cardReach));
      const placed = [...placedIds].flatMap((id) => nodesById.get(id) ?? []);
      freeRing({ ...anchor.position() }, nodes, radius, placed).forEach((position, i) => {
        nodes[i].position(position);
        placedIds.add(nodes[i].id());
        ringed.add(nodes[i].id());
      });
    });
  }
  return ringed;
}

/** The first drawing: the root in the middle (or where it was saved), the rest on rings. */
function layoutRings(instance: cytoscape.Core, elements: readonly cytoscape.ElementDefinition[], deps: ExplorationDrawingDeps): void {
  const rootId = deps.view.nodes.find((n) => n.isRoot)?.id;
  const placed = new Set<string>();
  if (rootId) {
    const saved = deps.savedPositions();
    const savedRoot = Object.hasOwn(saved, rootId) ? saved[rootId] : undefined;
    instance.getElementById(rootId).position(savedRoot ? { ...savedRoot } : { x: 0, y: 0 });
    placed.add(rootId);
  }
  placeOnRings(instance, elements, placed, deps);
  instance.layout({ name: "preset", fit: false }).run();
  deps.fitReadable(instance.elements(), 40);
  deps.persistPositions();
}

/**
 * Puts new nodes on rings around the nodes they hang off, then lets fCoSE
 * tidy up any overlap with every node that was already drawn pinned in place
 * — whichever algorithm the toolbar names, since Dagre cannot keep existing
 * positions.
 */
function placeNewNodes(
  instance: cytoscape.Core,
  fresh: cytoscape.NodeCollection,
  elements: readonly cytoscape.ElementDefinition[],
  deps: ExplorationDrawingDeps,
): void {
  const freshIds = new Set(fresh.map((n) => n.id()));
  const placed = new Set(instance.nodes().map((n) => n.id()).filter((id) => !freshIds.has(id)));
  const ringed = placeOnRings(instance, elements, placed, deps);

  const pinned: { nodeId: string; position: cytoscape.Position }[] = [];
  instance.nodes().forEach((n) => {
    if (!ringed.has(n.id())) pinned.push({ nodeId: n.id(), position: { ...n.position() } });
  });
  instance.one("layoutstop", () => {
    deps.fitReadable(fresh.union(fresh.neighborhood()), 60);
    deps.persistPositions();
  });
  instance
    .layout({
      ...layoutOptions("fcose", true),
      randomize: false,
      // fCoSE's own option, missing from cytoscape's typings.
      fixedNodeConstraint: pinned,
    } as unknown as cytoscape.LayoutOptions)
    .run();
}

/**
 * Draws the exploration into `instance`. The first drawing puts the root in
 * the middle and its neighbors on rings; later steps keep every drawn node
 * where it is and place only the new ones, next to the node they hang off.
 * The toolbar's algorithm applies when the reader re-runs the layout.
 */
export function drawExploration(instance: cytoscape.Core, isInitial: boolean, deps: ExplorationDrawingDeps): void {
  const elements = explorationElements(deps.view, { groupLabel: deps.groupLabel });
  const nextIds = new Set(elements.map((e) => e.data.id as string));
  // A new root can share nothing with the drawing; then there is no drawn node
  // to place the new ones around, and this is a first drawing again.
  const keepsNodes = instance.nodes().toArray().some((n) => nextIds.has(n.id()));
  if (isInitial || !keepsNodes) {
    instance.elements().remove();
    instance.add(elements);
    layoutRings(instance, elements, deps);
    return;
  }

  instance.elements().filter((e) => !nextIds.has(e.id())).remove();
  const keptIds = new Set(instance.nodes().map((n) => n.id()));
  for (const element of elements) {
    const existing = instance.getElementById(element.data.id as string);
    if (existing.nonempty()) {
      existing.data(element.data);
      existing.classes(element.classes ?? "");
    } else {
      instance.add(element);
    }
  }
  const fresh = instance.nodes().filter((n) => !keptIds.has(n.id()));
  if (fresh.nonempty()) placeNewNodes(instance, fresh, elements, deps);
}
