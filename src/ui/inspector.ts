/** Inspector contents for the Schema view and the triples view's All mode. */
import type { Messages } from "../locale";
import type { OntologyEdge, OntologyNode } from "../rdf/graphModel";
import type { SchemaEntity, SchemaModel, SchemaRelation } from "../rdf/schemaModel";
import { appendDefinitionList, appendHeading, appendListItem, appendParagraph, appendSubheading, element } from "./dom";

export function renderEntityInspector(doc: Document, panel: HTMLElement, entity: SchemaEntity, schema: SchemaModel, messages: Messages): void {
  appendHeading(doc, panel, `${entity.icon} ${entity.name}`);
  if (entity.description) appendParagraph(doc, panel, entity.description, "ov-inspector-desc");
  appendDefinitionList(doc, panel, [[messages.type, entity.origin], [messages.properties, String(entity.properties.length)], [messages.instances, String(entity.instanceCount)], ["IRI", entity.id]]);
  if (entity.properties.length) {
    appendSubheading(doc, panel, messages.properties);
    const list = element(doc, "ul", "ov-prop-list");
    for (const property of entity.properties) appendListItem(doc, list, `${property.isIdentifier ? "🔑 " : ""}${property.name}: ${property.type}`);
    panel.appendChild(list);
  }
  const incoming = schema.relations.filter((relation) => relation.target === entity.id);
  const outgoing = schema.relations.filter((relation) => relation.source === entity.id);
  appendRelations(doc, panel, "← Incoming", incoming, schema, false);
  appendRelations(doc, panel, "→ Outgoing", outgoing, schema, true);
}

export function renderRelationInspector(doc: Document, panel: HTMLElement, relation: SchemaRelation, schema: SchemaModel, messages: Messages): void {
  appendHeading(doc, panel, relation.name);
  if (relation.description) appendParagraph(doc, panel, relation.description, "ov-inspector-desc");
  const source = schema.entities.find((entity) => entity.id === relation.source)?.name ?? relation.source;
  const target = schema.entities.find((entity) => entity.id === relation.target)?.name ?? relation.target;
  appendDefinitionList(doc, panel, [[messages.type, relation.kind], ["Source", source], ["Target", target], ["Cardinality", relation.cardinality], ["Provenance", relation.provenance]]);
}

/** `link` is the `linkIris` "Open" link, shown under the name when given. */
export function renderTripleNodeInspector(doc: Document, panel: HTMLElement, node: OntologyNode, messages: Messages, link?: HTMLElement): void {
  appendHeading(doc, panel, node.label);
  if (link) {
    const row = element(doc, "p", "ov-iri-link-row");
    row.appendChild(link);
    panel.appendChild(row);
  }
  if (node.kind === "literal") {
    const details: Array<[string, string]> = [
      ["Value", node.literalValue ?? ""],
      ["Datatype", node.datatypeIri ?? ""],
    ];
    if (node.language) details.push(["Language", node.language]);
    appendDefinitionList(doc, panel, details);
    return;
  }
  if (node.comment) appendParagraph(doc, panel, node.comment, "ov-inspector-desc");
  appendDefinitionList(doc, panel, [[messages.type, node.kind], ["IRI", node.id]]);
}

export function renderTripleEdgeInspector(doc: Document, panel: HTMLElement, edge: OntologyEdge): void {
  appendHeading(doc, panel, edge.predicateLabel);
  appendDefinitionList(doc, panel, [["Source", edge.source], ["Predicate", edge.predicate], ["Target", edge.target]]);
}

function appendRelations(doc: Document, panel: HTMLElement, heading: string, relations: SchemaRelation[], schema: SchemaModel, outgoing: boolean): void {
  if (!relations.length) return;
  appendSubheading(doc, panel, heading);
  const list = doc.createElement("ul");
  for (const relation of relations) {
    const otherId = outgoing ? relation.target : relation.source;
    const other = schema.entities.find((entity) => entity.id === otherId)?.name ?? otherId;
    appendListItem(doc, list, `${relation.name} ${outgoing ? "→" : "←"} ${other}`);
  }
  panel.appendChild(list);
}
