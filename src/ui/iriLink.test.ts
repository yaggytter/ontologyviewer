import { describe, expect, it } from "vitest";
import { getMessages } from "../locale";
import { iriLink, webUrl } from "./iriLink";

describe("webUrl", () => {
  it("accepts http and https IRIs, normalized", () => {
    expect(webUrl("https://example.org/a#b")).toBe("https://example.org/a#b");
    expect(webUrl("HTTP://Example.org/x")).toBe("http://example.org/x");
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "urn:isbn:0451450523",
    "mailto:someone@example.org",
    "_:b0",
    "not a url",
    "",
  ])("refuses %j", (iri) => {
    expect(webUrl(iri)).toBeUndefined();
  });
});

describe("iriLink", () => {
  const en = getMessages("en");

  it("opens an http(s) IRI in a new tab, without the opener, named for the element", () => {
    const link = iriLink(document, { id: "https://example.org/blog/a", label: "Vehicle", kind: "individual" }, en)!;
    expect(link.tagName).toBe("A");
    expect(link.href).toBe("https://example.org/blog/a");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.textContent).toBe("Open");
    expect(link.getAttribute("aria-label")).toBe("Open Vehicle in a new tab");
  });

  it("keeps the visible word inside the accessible name in Japanese", () => {
    const link = iriLink(document, { id: "https://example.org/a", label: "車両", kind: "individual" }, getMessages("ja"))!;
    expect(link.getAttribute("aria-label")).toContain(link.textContent!);
    expect(link.getAttribute("aria-label")).toContain("車両");
    expect(link.getAttribute("aria-label")).toContain("新しいタブ");
  });

  it("puts a hostile label in as text only", () => {
    const link = iriLink(document, { id: "https://example.org/a", label: `<img src=x onerror="alert(1)">`, kind: "individual" }, en)!;
    expect(link.querySelector("img")).toBeNull();
    expect(link.getAttribute("aria-label")).toContain("<img");
  });

  it("takes a label with replacement patterns literally", () => {
    const link = iriLink(document, { id: "https://example.org/a", label: "$& $1", kind: "individual" }, en)!;
    expect(link.getAttribute("aria-label")).toBe("Open $& $1 in a new tab");
  });

  it("gives no link for literals or IRIs that are not web URLs", () => {
    expect(iriLink(document, { id: "https://example.org/a", label: "a", kind: "literal" }, en)).toBeUndefined();
    expect(iriLink(document, { id: "javascript:alert(1)", label: "x", kind: "resource" }, en)).toBeUndefined();
    expect(iriLink(document, { id: "_:b1", label: "x", kind: "resource" }, en)).toBeUndefined();
    expect(iriLink(document, { id: "https://example.org/b", label: "x", kind: "resource", isBlankNode: true }, en)).toBeUndefined();
  });
});
