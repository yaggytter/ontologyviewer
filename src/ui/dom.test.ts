import { describe, expect, it } from "vitest";
import { getMessages } from "../locale";
import { appendDefinitionList, appendParagraph, createDom, showZoom } from "./dom";
import { renderEntityInspector, renderRelationInspector, renderTripleEdgeInspector, renderTripleNodeInspector } from "./inspector";
import type { SchemaModel } from "../rdf/schemaModel";

const messages = getMessages("en");
const HOSTILE = `<img src=x onerror="alert(1)">`;

describe("createDom", () => {
  it("builds the toolbar with the triples mode controls hidden until the triples view", () => {
    const root = document.createElement("section");
    const dom = createDom(document, root, messages, "dagre");
    expect(dom.layout.value).toBe("dagre");
    expect(dom.exploration.modeGroup.getAttribute("aria-label")).toBe(messages.triplesModeLabel);
    expect(dom.exploration.exploreButton.textContent).toBe("Explore");
    expect(dom.exploration.backButton.textContent).toBe("← Back");
    for (const control of [dom.exploration.modeGroup, dom.exploration.backButton, dom.exploration.startButton, dom.exploration.schemaToggle, dom.exploration.startOverlay]) {
      expect(control.hidden).toBe(true);
    }
    expect(dom.stage.contains(dom.exploration.startOverlay)).toBe(true);
    expect(root.querySelector(".ov-compact-toggle")).toBeNull();
    expect(dom.exportButton.getAttribute("aria-label")).toBe(messages.exportPng);
  });

  it("writes text, never markup", () => {
    const parent = document.createElement("div");
    appendParagraph(document, parent, HOSTILE, "x");
    appendDefinitionList(document, parent, [[HOSTILE, HOSTILE]]);
    expect(parent.querySelector("img")).toBeNull();
    expect(parent.textContent).toContain(HOSTILE);
  });
});

describe("showZoom", () => {
  it("keeps the visible zoom level inside the reset button's accessible name", () => {
    const dom = createDom(document, document.createElement("section"), messages, "fcose");
    expect(dom.zoomLabel.getAttribute("aria-label")).toBe("Reset zoom: 100%");

    showZoom(dom.zoomLabel, messages, 2.5);

    expect(dom.zoomLabel.textContent).toBe("250%");
    expect(dom.zoomLabel.getAttribute("aria-label")).toBe("Reset zoom: 250%");
  });
});

describe("inspector renderers", () => {
  const schema: SchemaModel = {
    isEmpty: false,
    entities: [
      { id: "A", name: HOSTILE, icon: "📦", description: "desc", origin: "owlClass", properties: [{ name: "id", type: "string", isIdentifier: true }], instanceCount: 2, colorIndex: 0 },
      { id: "B", name: "B", icon: "📦", origin: "owlClass", properties: [], instanceCount: 0, colorIndex: 1 },
    ],
    relations: [{ id: "r", name: "rel", source: "A", target: "B", kind: "objectProperty", cardinality: "one-to-many", provenance: "declared" }],
  } as unknown as SchemaModel;

  it("renders an entity with properties and relations as text", () => {
    const panel = document.createElement("aside");
    renderEntityInspector(document, panel, schema.entities[0], schema, messages);
    expect(panel.querySelector("img")).toBeNull();
    expect(panel.textContent).toContain("🔑 id: string");
    expect(panel.textContent).toContain("rel → B");
    const other = document.createElement("aside");
    renderEntityInspector(document, other, schema.entities[1], schema, messages);
    expect(other.textContent).toContain(`rel ← ${HOSTILE}`);
  });

  it("renders a relation, a triples node, a literal and an edge", () => {
    const panel = document.createElement("aside");
    renderRelationInspector(document, panel, schema.relations[0], schema, messages);
    expect(panel.textContent).toContain("one-to-many");

    const node = document.createElement("aside");
    renderTripleNodeInspector(document, node, { id: "http://x/a", kind: "individual", label: "a", comment: "c", isBlankNode: false }, messages);
    expect(node.textContent).toContain("http://x/a");
    expect(node.textContent).toContain("c");

    const literal = document.createElement("aside");
    renderTripleNodeInspector(document, literal, { id: "_:literal:0", kind: "literal", label: "\"x\"@en", isBlankNode: false, literalValue: "x", datatypeIri: "rdf:langString", language: "en" }, messages);
    expect(literal.textContent).toContain("Language");

    const edge = document.createElement("aside");
    renderTripleEdgeInspector(document, edge, { id: "e", source: "s", predicate: "p", predicateLabel: "pl", target: "t" });
    expect(edge.textContent).toContain("pl");
  });
});
