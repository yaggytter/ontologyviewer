import { describe, it, expect } from "vitest";
import { searchSchema, searchTriples } from "./search";
import { buildSchemaModel, type SchemaModel } from "./rdf/schemaModel";
import { buildGraphModel } from "./rdf/graphModel";
import { parseTurtle } from "./rdf/parser";

const MOCK_SCHEMA: SchemaModel = {
  title: "Test",
  description: "Test schema",
  entities: [
    {
      id: "http://ex.org/Vendor",
      name: "Vendor",
      origin: "owlClass",
      properties: [
        { iri: "http://ex.org/vendorCode", name: "vendor code", type: "string", provenance: "declared" },
      ],
      instanceCount: 3,
      icon: "📦",
      colorIndex: 0,
      connectionGroup: { index: 1, count: 1, size: 3 },
    },
    {
      id: "http://ex.org/Product",
      name: "Product",
      origin: "owlClass",
      properties: [
        { iri: "http://ex.org/productName", name: "product name", type: "string", provenance: "declared" },
      ],
      instanceCount: 5,
      icon: "📦",
      colorIndex: 1,
      connectionGroup: { index: 1, count: 1, size: 3 },
    },
    {
      id: "http://ex.org/Stall",
      name: "Stall",
      origin: "owlClass",
      properties: [],
      instanceCount: 2,
      icon: "📦",
      colorIndex: 2,
      connectionGroup: { index: 1, count: 1, size: 3 },
    },
  ],
  relations: [
    {
      id: "http://ex.org/Vendor|operates|http://ex.org/Stall",
      name: "operates",
      source: "http://ex.org/Vendor",
      target: "http://ex.org/Stall",
      kind: "objectProperty",
      cardinality: "one-to-many",
      provenance: "declared",
    },
  ],
  isEmpty: false,
};

describe("searchSchema", () => {
  it("returns empty for empty query", () => {
    expect(searchSchema(MOCK_SCHEMA, "")).toHaveLength(0);
    expect(searchSchema(MOCK_SCHEMA, "  ")).toHaveLength(0);
  });

  it("finds entities by name", () => {
    const results = searchSchema(MOCK_SCHEMA, "Vendor");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].label).toBe("Vendor");
    expect(results[0].kind).toBe("entity");
  });

  it("finds properties by name", () => {
    const results = searchSchema(MOCK_SCHEMA, "vendor code");
    expect(results.some((r) => r.kind === "property")).toBe(true);
  });

  it("finds relations by name", () => {
    const results = searchSchema(MOCK_SCHEMA, "operates");
    expect(results.some((r) => r.kind === "relation")).toBe(true);
  });

  it("is case-insensitive", () => {
    const results = searchSchema(MOCK_SCHEMA, "vendor");
    expect(results.length).toBeGreaterThan(0);
  });

  it("respects limit", () => {
    const results = searchSchema(MOCK_SCHEMA, "a", 2);
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it("ranks exact matches higher", () => {
    const results = searchSchema(MOCK_SCHEMA, "product");
    const entityResult = results.find((r) => r.kind === "entity");
    expect(entityResult?.label).toBe("Product");
  });
});

describe("searchTriples", () => {
  it("leaves out schema results the view cannot act on, by any of their ids", () => {
    const quads = parseTurtle(`@prefix ex: <http://ex.org/> . @prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
ex:Animal a owl:Class . ex:Dog a owl:Class ; rdfs:subClassOf ex:Animal .`, "http://ex.org/").quads;
    const schema = buildSchemaModel(quads);
    const graph = buildGraphModel(quads);
    expect(searchTriples(schema, graph, "subclass").length).toBeGreaterThan(0);
    const seen: string[][] = [];
    expect(searchTriples(schema, graph, "subclass", 8, (ids) => { seen.push([...ids]); return false; })).toEqual([]);
    expect(seen.length).toBeGreaterThan(0);
  });

  it("leaves out elements the view cannot act on, before the limit", () => {
    const quads = parseTurtle(`@prefix ex: <http://ex.org/> .
${Array.from({ length: 10 }, (_, i) => `ex:item${i} ex:p ex:x .`).join("\n")}`, "http://ex.org/").quads;
    const results = searchTriples(buildSchemaModel(quads), buildGraphModel(quads), "item", 8, (ids) => !ids.includes("http://ex.org/item0"));
    expect(results).toHaveLength(8);
    expect(results.map((r) => r.id)).not.toContain("http://ex.org/item0");
  });

  const TTL = `@prefix : <https://example.org/t#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
:Topic a owl:Class ; rdfs:label "Topic" .
:Article a owl:Class ; rdfs:label "Article" .
:about a owl:ObjectProperty ; rdfs:label "about" ; rdfs:domain :Article ; rdfs:range :Topic .
:shacl a :Topic ; rdfs:label "SHACL" .
:shaclRules a :Article ; rdfs:label "Writing SHACL rules" ; :about :shacl ; :note [ rdfs:label "SHACL blank" ] ; :tag "SHACL literal" .
:untyped rdfs:label "Untyped thing" .
${Array.from({ length: 12 }, (_, i) => `:topic${i} a :Topic ; rdfs:label "Topic ${i}" .`).join("\n")}`;
  const quads = parseTurtle(TTL, "https://example.org/t#").quads;
  const schemaModel = buildSchemaModel(quads);
  const graphModel = buildGraphModel(quads);

  it("finds elements by name, strongest match first, with their type as the hint", () => {
    const results = searchTriples(schemaModel, graphModel, "shacl");
    expect(results.map((r) => r.label)).toEqual(["SHACL", "Writing SHACL rules"]);
    expect(results[0]).toMatchObject({ id: "https://example.org/t#shacl", kind: "element", meta: "Topic" });
    expect(results[1].meta).toBe("Article");
  });

  it("leaves out literals and blank nodes", () => {
    const labels = searchTriples(schemaModel, graphModel, "shacl").map((r) => r.label);
    expect(labels).not.toContain("SHACL blank");
    expect(labels.some((label) => label.includes("literal"))).toBe(false);
  });

  it("finds an element by its IRI or local name", () => {
    expect(searchTriples(schemaModel, graphModel, "https://example.org/t#untyped")[0]).toMatchObject({ label: "Untyped thing", meta: "https://example.org/t#untyped" });
    expect(searchTriples(schemaModel, graphModel, "shaclRules")[0].label).toBe("Writing SHACL rules");
  });

  it("does not list a class twice when the schema already has it", () => {
    const results = searchTriples(schemaModel, graphModel, "topic");
    expect(results.filter((r) => r.id === "https://example.org/t#Topic")).toHaveLength(1);
    expect(results[0]).toMatchObject({ id: "https://example.org/t#Topic", kind: "entity" });
  });

  it("keeps the limit of 8", () => {
    expect(searchTriples(schemaModel, graphModel, "topic")).toHaveLength(8);
  });

  it("gives a relation the IRI of its property, so the triples view can find it", () => {
    expect(searchTriples(schemaModel, graphModel, "about")[0]).toMatchObject({ kind: "relation", iri: "https://example.org/t#about" });
  });
});
