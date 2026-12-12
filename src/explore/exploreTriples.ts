import {
  isKnownVocabularyIri,
  lookupKnownTerm,
  RDF_TYPE,
  RDFS_COMMENT,
  RDFS_DOMAIN,
  RDFS_LABEL,
  RDFS_RANGE,
  RDFS_SUBCLASS_OF,
  RDFS_SUBPROPERTY_OF,
} from "../rdf/vocabulary";
import { LITERAL_NODE_PREFIX, type NodeKind, type OntologyEdge, type OntologyGraph, type OntologyNode } from "../rdf/graphModel";
import { GROUP_ID_PREFIX, type ExplorationState } from "./exploration";

/**
 * The triples view's exploration: instead of every triple at once, one root
 * and what is one edge away, grown by expanding nodes. Ported from the
 * Ontology-Driven Development extension's viewer.
 *
 * Why: half or more of a raw triples view's nodes are literal values, and
 * schema statements (domain, range, subClassOf) make up most of the edges of
 * a schema-heavy file, so drawing everything could not be read even at ~100
 * nodes. Here values become rows on their subject's card, types become chips,
 * schema statements are hidden unless asked for, and the reader only sees the
 * part of the graph they walked to.
 *
 * Everything here is pure, so it is tested without cytoscape.
 */

/** More edges than this of one predicate and direction collapse into "+N". */
export const GROUP_THRESHOLD = 8;

/** Schema statements, hidden by default because the schema view shows them better. */
const SCHEMA_PREDICATES: ReadonlySet<string> = new Set([RDFS_DOMAIN, RDFS_RANGE, RDFS_SUBCLASS_OF, RDFS_SUBPROPERTY_OF]);

export type Direction = "out" | "in";

export interface ExplorationIndexOptions {
  /** Draw domain, range, subClassOf and subPropertyOf edges. */
  showSchemaStatements: boolean;
}

export interface TypeChip {
  id: string;
  label: string;
}

/** A type on a card. Only a type the exploration can draw can become the root. */
export interface TypeBadge extends TypeChip {
  explorable: boolean;
}

interface Neighbor {
  id: string;
  edgeId: string;
  predicate: string;
  predicateLabel: string;
  direction: Direction;
}

export interface ExplorationIndex {
  nodes: ReadonlyMap<string, OntologyNode>;
  rows: ReadonlyMap<string, readonly string[]>;
  typeChips: ReadonlyMap<string, readonly TypeBadge[]>;
  adjacency: ReadonlyMap<string, readonly Neighbor[]>;
  edges: ReadonlyMap<string, OntologyEdge>;
}

export interface ExploredNode {
  id: string;
  label: string;
  kind: NodeKind;
  comment: string;
  rows: readonly string[];
  typeChips: readonly TypeBadge[];
  isRoot: boolean;
  isExpanded: boolean;
  /** Neighbors not drawn yet, so the card can say there is more behind it. */
  hiddenNeighborCount: number;
}

export interface ExploredGroup {
  id: string;
  ownerId: string;
  direction: Direction;
  predicateLabel: string;
  /** Members not drawn yet. */
  count: number;
}

export interface ExploredView {
  nodes: ExploredNode[];
  edges: OntologyEdge[];
  groups: ExploredGroup[];
}

export interface NeighborGroup {
  direction: Direction;
  predicateLabel: string;
  /** The id a collapsed "+N" group of these neighbors has; see groupId(). */
  groupId: string;
  items: TypeChip[];
}

export const EMPTY_VIEW: ExploredView = { nodes: [], edges: [], groups: [] };

export function groupId(ownerId: string, direction: Direction, predicate: string): string {
  return `${GROUP_ID_PREFIX}${direction}|${predicate}|${ownerId}`;
}

function iriTail(iri: string): string {
  const cut = Math.max(iri.lastIndexOf("#"), iri.lastIndexOf("/"));
  return cut >= 0 && cut < iri.length - 1 ? iri.slice(cut + 1) : iri;
}

function isTypeEdge(edge: OntologyEdge, allNodes: ReadonlyMap<string, OntologyNode>): boolean {
  return edge.predicate === RDF_TYPE && (allNodes.get(edge.source)?.types?.includes(edge.target) ?? false);
}

/**
 * Which nodes the exploration may draw at all: not literals, not standard
 * vocabulary terms that state nothing, and not IRIs the document only names
 * as an `rdf:type` (those are chips, like a class defined elsewhere).
 */
function explorableIds(graph: OntologyGraph, allNodes: ReadonlyMap<string, OntologyNode>): Set<string> {
  const mentioned = new Set<string>();
  const outgoing = new Set<string>();
  for (const edge of graph.edges) {
    mentioned.add(edge.source);
    if (isTypeEdge(edge, allNodes)) continue;
    outgoing.add(edge.source);
    mentioned.add(edge.target);
  }
  const isSink = (node: OntologyNode): boolean =>
    node.id.startsWith(LITERAL_NODE_PREFIX) || (!node.isBlankNode && isKnownVocabularyIri(node.id) && !outgoing.has(node.id));
  return new Set(graph.nodes.filter((node) => mentioned.has(node.id) && !isSink(node)).map((node) => node.id));
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const existing = map.get(key);
  if (existing) existing.push(value);
  else map.set(key, [value]);
}

/** A literal's or vocabulary term's text on its subject's card. */
function valueText(target: OntologyNode): string {
  if (target.literalValue === undefined) return target.label;
  return target.language ? `${target.literalValue} @${target.language}` : target.literalValue;
}

/** The label and comment already shown as the card's name and description. */
function isShownAlready(edge: OntologyEdge, subject: OntologyNode | undefined, target: OntologyNode): boolean {
  if (!subject || target.literalValue === undefined) return false;
  if (edge.predicate === RDFS_LABEL) return target.literalValue === subject.label;
  if (edge.predicate === RDFS_COMMENT) return target.literalValue === subject.comment;
  return false;
}

/** Indexes the graph once per document and setting; views are cheap to recompute from it. */
export function buildExplorationIndex(graph: OntologyGraph, options: ExplorationIndexOptions): ExplorationIndex {
  const allNodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const keep = explorableIds(graph, allNodes);
  const nodes = new Map([...keep].map((id) => [id, allNodes.get(id)!]));
  const rows = new Map<string, string[]>();
  const adjacency = new Map<string, Neighbor[]>();
  const edges = new Map<string, OntologyEdge>();
  const typeChips = new Map<string, TypeBadge[]>();

  // A property declared in the document reads better by its rdfs:label
  // ("booking ID") than by its IRI's tail ("bookingId").
  const named = (edge: OntologyEdge): OntologyEdge => {
    const property = allNodes.get(edge.predicate);
    return property && property.label !== edge.predicateLabel ? { ...edge, predicateLabel: property.label } : edge;
  };

  const link = (edge: OntologyEdge): void => {
    edges.set(edge.id, edge);
    const { predicate, predicateLabel } = edge;
    pushTo(adjacency, edge.source, { id: edge.target, edgeId: edge.id, predicate, predicateLabel, direction: "out" });
    pushTo(adjacency, edge.target, { id: edge.source, edgeId: edge.id, predicate, predicateLabel, direction: "in" });
  };

  for (const raw of graph.edges) {
    if (!keep.has(raw.source) || raw.source === raw.target || isTypeEdge(raw, allNodes)) continue;
    if (SCHEMA_PREDICATES.has(raw.predicate) && !options.showSchemaStatements) continue;
    const edge = named(raw);
    if (keep.has(edge.target)) {
      link(edge);
      continue;
    }
    const target = allNodes.get(edge.target);
    const isValue = target && (edge.target.startsWith(LITERAL_NODE_PREFIX) || isKnownVocabularyIri(edge.target));
    if (isValue && !isShownAlready(edge, allNodes.get(edge.source), target)) {
      pushTo(rows, edge.source, `${edge.predicateLabel}: ${valueText(target)}`);
    }
  }

  const typeLabel = lookupKnownTerm(RDF_TYPE)?.label ?? "rdf:type";
  for (const node of nodes.values()) {
    for (const type of node.types ?? []) {
      if (type === node.id) continue;
      // A type the document never describes (skos:Concept, or a class defined
      // elsewhere) still says what the node is, but it cannot become the root.
      if (!nodes.has(type)) {
        const label = lookupKnownTerm(type)?.label ?? allNodes.get(type)?.label ?? iriTail(type);
        pushTo(typeChips, node.id, { id: type, label, explorable: false });
        continue;
      }
      pushTo(typeChips, node.id, { id: type, label: nodes.get(type)!.label, explorable: true });
      // Only the class side lists the instance: expanding an instance must not
      // pull its class in (the chip stands for it), but a class as root shows
      // its instances.
      const edge: OntologyEdge = { id: `type|${node.id}|${type}`, source: node.id, predicate: RDF_TYPE, predicateLabel: typeLabel, target: type };
      edges.set(edge.id, edge);
      pushTo(adjacency, type, { id: node.id, edgeId: edge.id, predicate: RDF_TYPE, predicateLabel: typeLabel, direction: "in" });
    }
  }

  return { nodes, rows, typeChips, adjacency, edges };
}

interface Frontier {
  drawn: Set<string>;
  groups: ExploredGroup[];
}

function grow(index: ExplorationIndex, state: ExplorationState, rootId: string): Frontier {
  const drawn = new Set([rootId]);
  const collapsed: Array<Omit<ExploredGroup, "count"> & { memberIds: string[] }> = [];
  const revealed = new Set(state.revealedGroupIds);
  for (const ownerId of new Set([rootId, ...state.expandedIds])) {
    if (!drawn.has(ownerId)) continue;
    const byKey = new Map<string, Neighbor[]>();
    for (const neighbor of index.adjacency.get(ownerId) ?? []) {
      pushTo(byKey, groupId(ownerId, neighbor.direction, neighbor.predicate), neighbor);
    }
    for (const [id, members] of byKey) {
      const memberIds = [...new Set(members.map((m) => m.id))];
      if (memberIds.length > GROUP_THRESHOLD && !revealed.has(id)) {
        collapsed.push({ id, ownerId, direction: members[0].direction, predicateLabel: members[0].predicateLabel, memberIds });
        continue;
      }
      memberIds.forEach((m) => drawn.add(m));
    }
  }
  // Counted once everything is drawn: a later expansion may draw some of a
  // group's members, and a group with none left is not shown at all.
  const groups = collapsed
    .map(({ memberIds, ...group }) => ({ ...group, count: memberIds.filter((m) => !drawn.has(m)).length }))
    .filter((group) => group.count > 0);
  return { drawn, groups };
}

/** What to draw for one exploration state. Empty when the root is unset or gone. */
export function exploreView(index: ExplorationIndex, state: ExplorationState): ExploredView {
  const { rootId } = state;
  if (!rootId || !index.nodes.has(rootId)) return EMPTY_VIEW;
  const { drawn, groups } = grow(index, state, rootId);
  const expanded = new Set(state.expandedIds);
  const nodes = [...drawn].map((id): ExploredNode => {
    const node = index.nodes.get(id)!;
    const neighborIds = new Set((index.adjacency.get(id) ?? []).map((n) => n.id));
    return {
      id,
      label: node.label,
      kind: node.kind,
      comment: node.comment ?? "",
      rows: index.rows.get(id) ?? [],
      typeChips: index.typeChips.get(id) ?? [],
      isRoot: id === rootId,
      // The root always shows its neighbors; its "+N" groups open on their own.
      isExpanded: id === rootId || expanded.has(id),
      hiddenNeighborCount: [...neighborIds].filter((n) => !drawn.has(n)).length,
    };
  });
  const edges = [...index.edges.values()].filter((e) => drawn.has(e.source) && drawn.has(e.target));
  return { nodes, edges, groups };
}

/**
 * Roots to offer when none is chosen: the best connected first, filtered by
 * label. Blank nodes are left out — they are structure (RDF lists,
 * restrictions) with no name to recognize — but they can still be reached by
 * walking to them.
 */
export function explorationCandidates(index: ExplorationIndex, query: string, limit: number): ExploredNode[] {
  const needle = query.trim().toLowerCase();
  const degree = (id: string): number => new Set((index.adjacency.get(id) ?? []).map((n) => n.id)).size;
  return [...index.nodes.values()]
    .filter((node) => !node.isBlankNode)
    .filter((node) => !needle || node.label.toLowerCase().includes(needle) || node.id.toLowerCase().includes(needle))
    .map((node) => ({ node, degree: degree(node.id) }))
    .sort((a, b) => b.degree - a.degree || a.node.label.localeCompare(b.node.label))
    .slice(0, limit)
    .map(({ node, degree: count }) => ({
      id: node.id,
      label: node.label,
      kind: node.kind,
      comment: node.comment ?? "",
      rows: [],
      typeChips: index.typeChips.get(node.id) ?? [],
      isRoot: false,
      isExpanded: false,
      hiddenNeighborCount: count,
    }));
}

/** A node's neighbors by direction and predicate, outgoing first, for the side list. */
export function neighborGroups(index: ExplorationIndex, nodeId: string): NeighborGroup[] {
  const groups = new Map<string, NeighborGroup>();
  const ordered = [...(index.adjacency.get(nodeId) ?? [])].sort((a, b) =>
    a.direction === b.direction ? 0 : a.direction === "out" ? -1 : 1,
  );
  for (const neighbor of ordered) {
    const key = `${neighbor.direction}|${neighbor.predicate}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        direction: neighbor.direction,
        predicateLabel: neighbor.predicateLabel,
        groupId: groupId(nodeId, neighbor.direction, neighbor.predicate),
        items: [],
      };
      groups.set(key, group);
    }
    if (!group.items.some((item) => item.id === neighbor.id)) {
      group.items.push({ id: neighbor.id, label: index.nodes.get(neighbor.id)?.label ?? neighbor.id });
    }
  }
  return [...groups.values()];
}
