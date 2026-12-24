import type cytoscape from "cytoscape";
import type { ExploredNode, ExploredView } from "./exploreTriples";

/** Value rows shown on a card before the rest is summarized; the side list shows them all. */
export const MAX_CARD_ROWS = 5;

export interface ExplorationLabels {
  /** Template with `{0}` for the count and `{1}` for the predicate. */
  groupLabel: string;
}

/**
 * The card text: name, type chips, a few value rows, and how many neighbors
 * are still hidden behind it. `label` stays the bare name so search matches it.
 */
export function explorationCardLabel(node: ExploredNode): string {
  const lines = [node.label];
  if (node.typeChips.length > 0) {
    lines.push(node.typeChips.map((chip) => `«${chip.label}»`).join(" "));
  }
  lines.push(...node.rows.slice(0, MAX_CARD_ROWS));
  if (node.rows.length > MAX_CARD_ROWS) {
    lines.push(`… +${node.rows.length - MAX_CARD_ROWS}`);
  }
  if (!node.isExpanded && node.hiddenNeighborCount > 0) {
    lines.push(`(+${node.hiddenNeighborCount})`);
  }
  return lines.join("\n");
}

function groupEdgeId(groupId: string): string {
  return `${groupId}|edge`;
}

/** Cytoscape elements for one exploration view. */
export function explorationElements(view: ExploredView, labels: ExplorationLabels): cytoscape.ElementDefinition[] {
  const nodes = view.nodes.map((node) => ({
    data: {
      id: node.id,
      label: node.label,
      tripleLabel: explorationCardLabel(node),
      kind: node.kind,
      comment: node.comment,
    },
    classes: [node.isRoot ? "root" : "", node.isExpanded ? "expanded" : ""]
      .filter(Boolean)
      .join(" "),
  }));
  const edges = view.edges.map((edge) => ({
    data: { id: edge.id, source: edge.source, target: edge.target, edgeLabel: edge.predicateLabel },
  }));
  const groups = view.groups.flatMap((group) => {
    // Replacer functions, so a label such as "cost $& tax" is not read as a pattern.
    const text = labels.groupLabel.replace("{0}", () => String(group.count)).replace("{1}", () => group.predicateLabel);
    const [source, target] = group.direction === "out" ? [group.ownerId, group.id] : [group.id, group.ownerId];
    return [
      { data: { id: group.id, label: text, tripleLabel: text, kind: "group", comment: "" }, classes: "group" },
      { data: { id: groupEdgeId(group.id), source, target, edgeLabel: group.predicateLabel }, classes: "group-edge" },
    ];
  });
  return [...nodes, ...edges, ...groups];
}

/**
 * For each node new to the drawing, an already drawn node it hangs off, so
 * it can be placed next to it instead of somewhere random.
 */
export function anchorsForNewNodes(
  elements: readonly cytoscape.ElementDefinition[],
  existingIds: ReadonlySet<string>,
): Map<string, string> {
  const anchors = new Map<string, string>();
  for (const element of elements) {
    const { source, target } = element.data as { source?: string; target?: string };
    if (!source || !target) {
      continue;
    }
    if (existingIds.has(source) && !existingIds.has(target) && !anchors.has(target)) {
      anchors.set(target, source);
    } else if (existingIds.has(target) && !existingIds.has(source) && !anchors.has(source)) {
      anchors.set(source, target);
    }
  }
  return anchors;
}

/** Room left between two cards on a ring. */
const RING_GAP = 60;

/**
 * The ring radius that keeps cards apart: far enough from the center card,
 * and long enough around for every card side by side. `reaches` are half of
 * each card's larger side.
 */
export function ringRadius(centerReach: number, reaches: readonly number[]): number {
  if (reaches.length === 0) {
    return 0;
  }
  const outward = centerReach + Math.max(...reaches) + RING_GAP * 2;
  const around = reaches.reduce((sum, r) => sum + 2 * r + RING_GAP, 0) / (2 * Math.PI);
  return Math.max(outward, around);
}

/**
 * Spreads `count` positions on a ring around an anchor, so new neighbors do
 * not pile up. The first is straight up, turned clockwise by `rotation` radians.
 */
export function ringPositions(center: cytoscape.Position, count: number, radius = 220, rotation = 0): cytoscape.Position[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / Math.max(count, 1) - Math.PI / 2 + rotation;
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  });
}
