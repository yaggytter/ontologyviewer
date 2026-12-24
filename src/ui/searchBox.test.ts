import { describe, expect, it, vi } from "vitest";
import { getMessages } from "../locale";
import type { SearchResult } from "../search";
import { createSearchBox } from "./searchBox";

const HOSTILE = `<img src=x onerror="alert(1)">`;

function setup(found: SearchResult[]) {
  const input = document.createElement("input");
  const results = document.createElement("div");
  results.hidden = true;
  const onSelect = vi.fn();
  const onClear = vi.fn();
  const find = vi.fn(() => found);
  const box = createSearchBox({ doc: document, input, results, messages: getMessages("en"), find, onSelect, onClear });
  const abort = new AbortController();
  box.install(abort.signal);
  const type = (value: string) => {
    input.value = value;
    input.dispatchEvent(new Event("input"));
  };
  return { box, input, results, onSelect, onClear, find, type, abort };
}

describe("createSearchBox", () => {
  it("lists results as text and selects one on click, closing the dropdown", () => {
    const result: SearchResult = { id: "x", kind: "element", label: HOSTILE, meta: "Topic" };
    const h = setup([result]);
    h.type("shacl");
    expect(h.find).toHaveBeenCalledWith("shacl");
    expect(h.results.hidden).toBe(false);
    expect(h.results.querySelector("img")).toBeNull();
    expect(h.results.textContent).toContain(HOSTILE);
    h.results.querySelector("button")!.click();
    expect(h.onSelect).toHaveBeenCalledWith(result);
    expect(h.input.value).toBe("");
    expect(h.results.hidden).toBe(true);
  });

  it("says when nothing matches, and clears on an empty query or Escape", () => {
    const h = setup([]);
    h.type("zzz");
    expect(h.results.textContent).toBe("No results");
    h.type("  ");
    expect(h.results.hidden).toBe(true);
    expect(h.onClear).toHaveBeenCalledTimes(1);
    h.input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(h.onClear).toHaveBeenCalledTimes(2);
  });

  it("words the hint for the view on screen", () => {
    const h = setup([]);
    h.box.setView("triples");
    expect(h.input.placeholder).toBe("Search classes, relations, elements…");
    expect(h.input.getAttribute("aria-label")).toBe(h.input.placeholder);
    h.box.setView("schema");
    expect(h.input.placeholder).toBe("Search classes, relations, properties…");
  });

  it("stops listening once its signal aborts", () => {
    const h = setup([]);
    h.abort.abort();
    h.type("zzz");
    expect(h.find).not.toHaveBeenCalled();
  });
});
