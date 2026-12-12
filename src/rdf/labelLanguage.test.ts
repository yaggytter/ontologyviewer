import { describe, expect, it } from "vitest";
import { labelLanguageFor, pickByLanguage } from "./labelLanguage";
import { parseTurtle } from "./parser";
import { buildGraphModel } from "./graphModel";
import { buildSchemaModel } from "./schemaModel";

const v = (value: string, language?: string): { value: string; language?: string } => ({ value, language });

describe("pickByLanguage", () => {
  const bilingual = [v("Component", "en"), v("部品", "ja")];

  it("prefers the preferred language", () => {
    expect(pickByLanguage(bilingual, "en")?.value).toBe("Component");
    expect(pickByLanguage(bilingual, "ja")?.value).toBe("部品");
  });

  it("matches on the primary subtag and ignores case", () => {
    expect(pickByLanguage([v("Colour", "en-GB"), v("色", "ja")], "en-us")?.value).toBe("Colour");
    expect(pickByLanguage([v("x", "JA"), v("y", "en")], "ja")?.value).toBe("x");
  });

  it("falls back to untagged, then English, then the last value", () => {
    expect(pickByLanguage([v("Komponente", "de"), v("plain"), v("Component", "en")], "ja")?.value).toBe("plain");
    expect(pickByLanguage([v("Komponente", "de"), v("Component", "en")], "ja")?.value).toBe("Component");
    expect(pickByLanguage([v("Komponente", "de"), v("composant", "fr")], "ja")?.value).toBe("composant");
  });

  it("keeps last-one-wins without a preferred language, and among equal ranks", () => {
    expect(pickByLanguage(bilingual)?.value).toBe("部品");
    expect(pickByLanguage([v("a"), v("b")], "en")?.value).toBe("b");
    expect(pickByLanguage([], "en")).toBeUndefined();
  });
});

describe("labelLanguageFor", () => {
  it("uses an explicit locale as is", () => {
    expect(labelLanguageFor("ja", "en-US")).toBe("ja");
    expect(labelLanguageFor("en", "ja-JP")).toBe("en");
  });

  it("uses the full browser language for auto, so en-GB labels can win", () => {
    expect(labelLanguageFor("auto", "en-GB")).toBe("en-gb");
    expect(labelLanguageFor("auto", "de-DE")).toBe("de-de");
  });

  it("falls back to English when the browser gives no language", () => {
    expect(labelLanguageFor("auto", undefined)).toBe("en");
    expect(labelLanguageFor("auto", "")).toBe("en");
  });
});

const BILINGUAL_TTL = `
@prefix : <http://example.org/> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
:Component a owl:Class ;
  rdfs:label "Component"@en, "部品"@ja ;
  rdfs:comment "A part."@en, "製品の部品。"@ja .
:Concept skos:prefLabel "Thing"@en, "もの"@ja .
`;

describe("label language in the diagram models", () => {
  const { quads } = parseTurtle(BILINGUAL_TTL, "http://example.org/");
  const component = "http://example.org/Component";

  it("shows the schema entity's name and description in the preferred language", () => {
    const entity = (lang: string) => buildSchemaModel(quads, lang).entities.find((e) => e.id === component);
    expect(entity("en")?.name).toBe("Component");
    expect(entity("ja")?.name).toBe("部品");
    expect(entity("en")?.description).toBe("A part.");
    expect(entity("ja")?.description).toBe("製品の部品。");
  });

  it("shows the triples node's label and comment in the preferred language", () => {
    const node = (lang: string) => buildGraphModel(quads, lang).nodes.find((n) => n.id === component);
    expect(node("en")?.label).toBe("Component");
    expect(node("ja")?.label).toBe("部品");
    expect(node("ja")?.comment).toBe("製品の部品。");
  });

  it("keeps every label literal as its own node and edge, so no quad is dropped", () => {
    const model = buildGraphModel(quads, "ja");
    expect(model.edges).toHaveLength(quads.length);
  });

  it("renders a document without language tags identically in any language", () => {
    const plain = parseTurtle(`@prefix : <http://example.org/> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
:A a owl:Class ; rdfs:label "A" ; rdfs:label "A2" ; rdfs:comment "c" .
:B a owl:Class ; rdfs:subClassOf :A .`, "http://example.org/").quads;
    expect(buildSchemaModel(plain, "ja")).toEqual(buildSchemaModel(plain));
    expect(buildGraphModel(plain, "en")).toEqual(buildGraphModel(plain));
  });
});
