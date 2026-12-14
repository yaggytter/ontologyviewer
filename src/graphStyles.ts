/** Cytoscape elements, stylesheets and layout options for both views. */
import type cytoscape from "cytoscape";
import type { LayoutName } from "./types";
import type { OntologyGraph } from "./rdf/graphModel";
import type { SchemaModel } from "./rdf/schemaModel";
import { COLOR_PALETTE_SIZE } from "./rdf/appearance";
import { accessibleTextColor, paletteColorFor, paletteSurfaceFor } from "./theme";
import { canvasTextMeasurer, createLabelBoxer, LABEL_FONT_FAMILY, type LabelBox } from "./ui/labelBox";

const MAX_CARD_PROPERTIES = 7;

export function schemaElements(schema: SchemaModel): cytoscape.ElementDefinition[] {
  const nodes = schema.entities.map((entity) => {
    const properties = entity.properties.slice(0, MAX_CARD_PROPERTIES).map((property) => `${property.isIdentifier ? "🔑 " : ""}${property.name}: ${property.type}`);
    const more = entity.properties.length > properties.length ? [`… +${entity.properties.length - properties.length}`] : [];
    return {
      data: {
        id: entity.id,
        label: [`${entity.icon}  ${entity.name}`, ...properties, ...more].join("\n"),
        colorIndex: entity.colorIndex,
        colorOverride: entity.colorOverride ?? null,
        origin: entity.origin,
        height: Math.min(210, 70 + (properties.length + more.length) * 18),
      },
    } satisfies cytoscape.ElementDefinition;
  });
  const seen = new Set<string>();
  const loops = new Map<string, number>();
  const edges: cytoscape.ElementDefinition[] = [];
  for (const relation of schema.relations) {
    if (seen.has(relation.id)) continue;
    seen.add(relation.id);
    const loopIndex = relation.source === relation.target ? loops.get(relation.source) ?? 0 : 0;
    if (relation.source === relation.target) loops.set(relation.source, loopIndex + 1);
    const cardinality = relation.cardinality === "unspecified" ? "" : ` (${cardinalityBadge(relation.cardinality)})`;
    edges.push({ data: {
      id: relation.id,
      source: relation.source,
      target: relation.target,
      edgeLabel: relation.kind === "subClassOf" ? "" : `${relation.name}${cardinality}`,
      kind: relation.kind,
      provenance: relation.provenance,
      loopIndex,
    } });
  }
  return [...nodes, ...edges];
}

/** Every parsed triple as a node-edge-node, for the triples view's All mode. */
export function allTriplesElements(graph: OntologyGraph): cytoscape.ElementDefinition[] {
  return [
    ...graph.nodes.map((node) => ({
      // `label` stays the bare name so search keeps matching it; `tripleLabel`
      // is what the stylesheet draws, which the exploration fills with rows.
      data: { id: node.id, label: node.label, tripleLabel: node.label, kind: node.kind },
    })),
    ...graph.edges.map((edge) => ({ data: { id: edge.id, source: edge.source, target: edge.target, edgeLabel: edge.predicateLabel } })),
  ];
}

export function schemaStyles(dark: boolean): cytoscape.StylesheetStyle[] {
  const canvas = dark ? "#1e1e1e" : "#ffffff";
  return [
    { selector: "node", style: {
      label: "data(label)", "text-valign": "center", "text-halign": "center",
      "text-wrap": "wrap", "text-max-width": "190px", "font-size": 12, width: 220, height: "data(height)",
      shape: "round-rectangle", "border-width": 2.5,
      "background-color": (node: cytoscape.NodeSingular) => node.data("colorOverride") as string || paletteSurfaceFor(node.data("colorIndex") as number, COLOR_PALETTE_SIZE, dark),
      "border-color": (node: cytoscape.NodeSingular) => node.data("colorOverride") as string || paletteColorFor(node.data("colorIndex") as number, COLOR_PALETTE_SIZE, dark),
      color: (node: cytoscape.NodeSingular) => accessibleTextColor(node.data("colorOverride") as string || paletteSurfaceFor(node.data("colorIndex") as number, COLOR_PALETTE_SIZE, dark), canvas),
    } as unknown as cytoscape.Css.Node },
    { selector: "node[origin = 'skosConcept']", style: { shape: "ellipse" } as cytoscape.Css.Node },
    { selector: "node[origin = 'inferred']", style: { "border-style": "dashed", opacity: 0.85 } as cytoscape.Css.Node },
    { selector: "node:selected", style: { "border-color": "#007fd4", "border-width": 4 } as cytoscape.Css.Node },
    { selector: "edge", style: edgeStyle(dark) },
    { selector: "edge[kind = 'subClassOf']", style: { "line-color": "#b180d7", "target-arrow-color": "#b180d7", "target-arrow-shape": "triangle-tee" } as cytoscape.Css.Edge },
    { selector: "edge[kind = 'skosBroader']", style: { "line-color": "#16875c", "target-arrow-color": "#16875c" } as cytoscape.Css.Edge },
    { selector: "edge[provenance != 'declared']", style: { "line-style": "dashed", opacity: 0.65 } as cytoscape.Css.Edge },
    { selector: ".dimmed", style: { opacity: 0.1 } },
  ];
}

const TRIPLE_FONT_SIZE = 11;
const LITERAL_FONT_SIZE = 10;
const TRIPLE_TEXT_MAX_WIDTH = 170;
const TRIPLE_PADDING = 10;

let tripleBoxer: ((text: string, fontSize: number) => LabelBox) | undefined;

/** The card size for a triples-view node, from its label (see ui/labelBox). */
function tripleBox(node: cytoscape.NodeSingular): LabelBox {
  tripleBoxer ??= createLabelBoxer(
    { maxWidth: TRIPLE_TEXT_MAX_WIDTH, padding: TRIPLE_PADDING },
    canvasTextMeasurer(typeof document === "undefined" ? undefined : document),
  );
  const fontSize = node.data("kind") === "literal" ? LITERAL_FONT_SIZE : TRIPLE_FONT_SIZE;
  return tripleBoxer(String(node.data("tripleLabel") ?? ""), fontSize);
}

export function triplesStyles(dark: boolean): cytoscape.StylesheetStyle[] {
  const link = dark ? "#4daafc" : "#0b6bcb";
  return [
    { selector: "node", style: {
      // `tripleLabel` carries the exploration's type chips and value rows as
      // extra lines, so the box must wrap and size to its content.
      label: "data(tripleLabel)", "text-valign": "center", "text-halign": "center", "text-wrap": "wrap", "text-max-width": `${TRIPLE_TEXT_MAX_WIDTH}px`,
      "text-justification": "left", "font-family": LABEL_FONT_FAMILY,
      // Explicit sizes, not the deprecated `width: "label"`: with it, cytoscape
      // 3.35 can treat whole groups of nodes as taking no space, and then draws
      // none of their edges.
      width: (node: cytoscape.NodeSingular) => tripleBox(node).width,
      height: (node: cytoscape.NodeSingular) => tripleBox(node).height,
      shape: "round-rectangle", "font-size": TRIPLE_FONT_SIZE, "border-width": 1.5,
      "background-color": dark ? "#2d2d2d" : "#f1f5f9", "border-color": dark ? "#666" : "#94a3b8", color: dark ? "#eee" : "#1e293b",
    } as unknown as cytoscape.Css.Node },
    { selector: "node[kind = 'class']", style: { "background-color": dark ? "#18324b" : "#dbeafe", "border-color": "#3b82f6" } as cytoscape.Css.Node },
    { selector: "node[kind = 'property']", style: { "background-color": dark ? "#3b1f3b" : "#fce7f3", "border-color": "#a855f7" } as cytoscape.Css.Node },
    { selector: "node[kind = 'individual']", style: { "background-color": dark ? "#1f3b2a" : "#dcfce7", "border-color": "#16a34a" } as cytoscape.Css.Node },
    { selector: "node[kind = 'literal']", style: {
      "font-size": LITERAL_FONT_SIZE, "border-style": "dashed",
      "background-color": dark ? "#38331f" : "#fef9c3", "border-color": dark ? "#d6b94c" : "#ca8a04",
    } as cytoscape.Css.Node },
    // Exploration: the root stands out, and a collapsed "+N" group reads as a
    // placeholder rather than an element of the document.
    { selector: "node.root", style: { "border-width": 3, "border-color": "#007fd4" } as cytoscape.Css.Node },
    { selector: "node.group", style: {
      "background-color": dark ? "#1e1e1e" : "#ffffff", color: link,
      "border-style": "dashed", "border-width": 1.5, "border-color": link, "text-justification": "center",
    } as unknown as cytoscape.Css.Node },
    { selector: "node:selected", style: { "border-color": "#007fd4", "border-width": 3 } as cytoscape.Css.Node },
    { selector: "edge", style: edgeStyle(dark) },
    { selector: "edge.group-edge", style: { "line-style": "dashed" } as cytoscape.Css.Edge },
    { selector: ".dimmed", style: { opacity: 0.1 } },
  ];
}

function edgeStyle(dark: boolean): cytoscape.Css.Edge {
  return {
    label: "data(edgeLabel)", "font-size": 10, color: dark ? "#aaa" : "#475569",
    "text-background-color": dark ? "#1e1e1e" : "#ffffff", "text-background-opacity": 0.9, "text-background-padding": "4px",
    width: 1.8, "line-color": dark ? "#777" : "#64748b", "target-arrow-color": dark ? "#777" : "#64748b",
    "target-arrow-shape": "triangle", "curve-style": "bezier",
  } as cytoscape.Css.Edge;
}

/** Room between two cards along an edge, on top of how far each card reaches. */
const CARD_EDGE_GAP = 90;

/** Half of a node's larger side: how far its card reaches from its center. */
function reach(node: cytoscape.NodeSingular): number {
  return Math.max(node.width(), node.height()) / 2;
}

/**
 * Edge length for tall, multi-line cards (the exploration writes values onto
 * them), so two neighbors do not land on top of each other.
 */
function cardEdgeLength(edge: cytoscape.EdgeSingular): number {
  return CARD_EDGE_GAP + reach(edge.source()) + reach(edge.target());
}

/** Layout defaults; `cards` tunes fCoSE for the exploration's taller cards. */
export function layoutOptions(name: LayoutName, cards = false): cytoscape.LayoutOptions {
  if (name === "dagre") return { name, animate: false, fit: false, padding: 42, nodeSep: 86, edgeSep: 34, rankSep: 118 } as cytoscape.LayoutOptions;
  return {
    name, animate: false, fit: false, padding: 42, quality: "default",
    idealEdgeLength: cards ? cardEdgeLength : 150,
    nodeRepulsion: cards ? 20_000 : 8800,
    nodeSeparation: 80,
  } as cytoscape.LayoutOptions;
}

function cardinalityBadge(value: string): string {
  return ({ "one-to-one": "1:1", "one-to-many": "1:N", "many-to-one": "N:1", "many-to-many": "N:N" } as Record<string, string>)[value] ?? "";
}
