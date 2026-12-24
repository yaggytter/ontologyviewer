import type { SchemaModel } from "./rdf/schemaModel";
import type { OntologyGraph } from "./rdf/graphModel";

export type SearchResultKind = "entity" | "relation" | "property" | "element";

export interface SearchResult {
  id: string;
  kind: SearchResultKind;
  label: string;
  meta: string;
  ownerId?: string;
  /** A relation's property IRI: what the triples view draws for it. */
  iri?: string;
}

interface RankedResult extends SearchResult {
  score: number;
}

const DEFAULT_LIMIT = 8;
const KIND_ORDER: Record<SearchResultKind, number> = { entity: 0, relation: 1, property: 2, element: 3 };

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

function labelScore(label: string, query: string): number | undefined {
  const n = normalize(label);
  if (n === query) return 0;
  if (n.startsWith(query)) return 1;
  if (n.split(/[\s._:/-]+/).some((p) => p.startsWith(query))) return 2;
  if (n.includes(query)) return 3;
  return undefined;
}

/**
 * An IRI matches as a whole, or by its local name. Matching inside the whole
 * IRI would find every element for a query like "ex" (example.org).
 */
function iriScore(iri: string, query: string): number | undefined {
  const n = normalize(iri);
  if (n === query) return 0;
  if (query.includes(":") && n.startsWith(query)) return 1;
  const localName = iri.split(/[#/]/).filter(Boolean).at(-1);
  return localName ? labelScore(localName, query) : undefined;
}

function bestScore(...scores: Array<number | undefined>): number | undefined {
  const found = scores.filter((score): score is number => score !== undefined);
  return found.length > 0 ? Math.min(...found) : undefined;
}

function rankSchema(schema: SchemaModel, query: string): RankedResult[] {
  const entityNames = new Map(schema.entities.map((e) => [e.id, e.name]));
  const ranked: RankedResult[] = [];

  for (const entity of schema.entities) {
    const score = labelScore(entity.name, query);
    if (score !== undefined) {
      ranked.push({
        id: entity.id,
        kind: "entity",
        label: entity.name,
        meta: `${entity.properties.length} properties · ${entity.instanceCount} instances`,
        score,
      });
    }
    for (const prop of entity.properties) {
      const ps = labelScore(prop.name, query);
      if (ps !== undefined) {
        ranked.push({
          id: prop.iri,
          ownerId: entity.id,
          kind: "property",
          label: prop.name,
          meta: `${entity.name} · ${prop.type}`,
          score: ps,
        });
      }
    }
  }

  for (const rel of schema.relations) {
    const sn = entityNames.get(rel.source) ?? rel.source;
    const tn = entityNames.get(rel.target) ?? rel.target;
    const score = labelScore(rel.name, query);
    if (score !== undefined) {
      ranked.push({
        id: rel.id,
        ...(rel.iri ? { iri: rel.iri } : {}),
        kind: "relation",
        label: rel.name,
        meta: `${sn} → ${tn}`,
        score,
      });
    }
  }
  return ranked;
}

function finish(ranked: readonly RankedResult[], limit: number): SearchResult[] {
  return [...ranked]
    .sort((a, b) => a.score - b.score || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map(({ score: _, ...r }) => r);
}

/** Every id a result can be found by on a canvas: its own, its IRI, its owner's. */
export function resultIds(result: Pick<SearchResult, "id" | "iri" | "ownerId">): string[] {
  return [result.id, result.iri, result.ownerId].filter((id): id is string => Boolean(id));
}

/** Classes, relations and properties, for the schema view. */
export function searchSchema(schema: SchemaModel, rawQuery: string, limit = DEFAULT_LIMIT): SearchResult[] {
  const query = normalize(rawQuery.trim());
  if (!query || limit <= 0) return [];
  return finish(rankSchema(schema, query), limit);
}

/**
 * For the triples view: what `searchSchema` finds, plus the graph's own
 * elements by name, IRI or local name, with their types' names as the hint.
 * Literals and blank nodes are left out (they have no name to look for), and
 * an element the schema results already cover is listed once.
 *
 * `canShow` keeps only results the view can act on, such as the Explore
 * mode's possible starting points. It gets a result's ids (its own, its IRI,
 * its owner's) and applies before the limit, so it never leaves fewer
 * results than there are.
 */
export function searchTriples(
  schema: SchemaModel,
  graph: OntologyGraph,
  rawQuery: string,
  limit = DEFAULT_LIMIT,
  canShow: (ids: readonly string[]) => boolean = () => true,
): SearchResult[] {
  const query = normalize(rawQuery.trim());
  if (!query || limit <= 0) return [];
  const ranked = rankSchema(schema, query).filter((result) => canShow(resultIds(result)));
  const covered = new Set(ranked.flatMap((r) => (r.iri ? [r.id, r.iri] : [r.id])));
  const labels = new Map(graph.nodes.map((node) => [node.id, node.label]));
  for (const node of graph.nodes) {
    if (node.kind === "literal" || node.isBlankNode || covered.has(node.id) || !canShow([node.id])) continue;
    const score = bestScore(labelScore(node.label, query), iriScore(node.id, query));
    if (score === undefined) continue;
    const types = (node.types ?? []).map((type) => labels.get(type) ?? type);
    ranked.push({ id: node.id, kind: "element", label: node.label, meta: types.length > 0 ? types.join(", ") : node.id, score });
  }
  return finish(ranked, limit);
}
