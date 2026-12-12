import { describe, expect, it } from "vitest";
import cytoscape from "cytoscape";
import { allTriplesElements, layoutOptions, schemaElements, schemaStyles, triplesStyles } from "./graphStyles";
import { parseTurtle } from "./rdf/parser";
import { buildGraphModel } from "./rdf/graphModel";
import { buildSchemaModel } from "./rdf/schemaModel";

const TTL = `@prefix : <http://ex.org/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
:A a owl:Class . :B a owl:Class ; rdfs:subClassOf :A .
${Array.from({ length: 9 }, (_, i) => `:p${i} a owl:DatatypeProperty ; rdfs:domain :A ; rdfs:range xsd:string .`).join("\n")}
:r a owl:ObjectProperty ; rdfs:domain :A ; rdfs:range :A .`;

describe("graph elements", () => {
  const { quads } = parseTurtle(TTL, "http://ex.org/");

  it("draws every parsed triple in the All mode", () => {
    const graph = buildGraphModel(quads);
    const elements = allTriplesElements(graph);
    expect(elements.filter((e) => "source" in e.data)).toHaveLength(quads.length);
    expect(elements.find((e) => e.data.id === "http://ex.org/A")?.data.tripleLabel).toBe("A");
  });

  it("summarizes long property lists and numbers self-loops on schema cards", () => {
    const elements = schemaElements(buildSchemaModel(quads));
    const a = elements.find((e) => e.data.id === "http://ex.org/A");
    expect(String(a?.data.label)).toContain("… +2");
    const loop = elements.find((e) => e.data.source === "http://ex.org/A" && e.data.target === "http://ex.org/A");
    expect(loop?.data.loopIndex).toBe(0);
  });
});

describe("styles and layouts", () => {
  it("builds both stylesheets in both themes", () => {
    for (const dark of [false, true]) {
      expect(schemaStyles(dark).length).toBeGreaterThan(5);
      expect(triplesStyles(dark).map((s) => s.selector)).toEqual(expect.arrayContaining(["node.root", "node.group", "edge.group-edge"]));
    }
  });

  it("tunes fCoSE for cards and leaves Dagre alone", () => {
    expect(layoutOptions("dagre", true)).toMatchObject({ name: "dagre", rankSep: 118 });
    const cards = layoutOptions("fcose", true) as unknown as { idealEdgeLength: (edge: unknown) => number; nodeRepulsion: number };
    expect(cards.nodeRepulsion).toBe(20_000);
    const cy = cytoscape({ headless: true, elements: [{ data: { id: "a" } }, { data: { id: "b" } }, { data: { id: "e", source: "a", target: "b" } }] });
    expect(cards.idealEdgeLength(cy.getElementById("e"))).toBeGreaterThanOrEqual(90);
    expect((layoutOptions("fcose") as unknown as { idealEdgeLength: number }).idealEdgeLength).toBe(150);
  });
});
