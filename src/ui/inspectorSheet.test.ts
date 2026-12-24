import { describe, expect, it, vi } from "vitest";
import { COLLAPSED_CLASS, createInspectorSheet } from "./inspectorSheet";

function rect(width: number, height: number): DOMRect {
  return { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) } as DOMRect;
}

function setup(rootWidth: number, maxHeight = "52%", graphHeight = 400) {
  const root = document.createElement("section");
  const body = document.createElement("div");
  const inspector = document.createElement("aside");
  body.appendChild(inspector);
  root.appendChild(body);
  document.body.replaceChildren(root);
  // clientWidth is inside the border; the container query also leaves out padding.
  vi.spyOn(root, "clientWidth", "get").mockReturnValue(rootWidth);
  vi.spyOn(body, "getBoundingClientRect").mockReturnValue(rect(rootWidth, 400));
  vi.spyOn(inspector, "getBoundingClientRect").mockReturnValue(rect(rootWidth, 120));
  const graph = document.createElement("div");
  vi.spyOn(graph, "getBoundingClientRect").mockReturnValue(rect(rootWidth, graphHeight));
  inspector.style.maxHeight = maxHeight;
  return { root, inspector, sheet: createInspectorSheet(root, inspector, graph) };
}

describe("createInspectorSheet", () => {
  it("measures narrowness inside the root's border and padding, like the container query", () => {
    const { root, sheet } = setup(770);
    expect(sheet.isNarrow()).toBe(false);
    root.style.padding = "0 6px";
    expect(sheet.isNarrow()).toBe(true);
  });

  it("starts collapsed and opens and collapses on request", () => {
    const { inspector, sheet } = setup(700);
    expect(inspector.classList.contains(COLLAPSED_CLASS)).toBe(true);
    sheet.open();
    expect(sheet.isCollapsed()).toBe(false);
    sheet.collapse();
    expect(sheet.isCollapsed()).toBe(true);
  });

  it("covers its full height when narrow and open, so a fit leaves room for it", () => {
    const { sheet } = setup(700);
    expect(sheet.cover()).toBe(0);
    sheet.open();
    expect(sheet.isNarrow()).toBe(true);
    expect(sheet.cover()).toBeCloseTo(400 * 0.52);
  });

  it("counts the canvas that reaches below the sheet's parent, under the stats bar", () => {
    const { sheet } = setup(340, "52%", 440);
    sheet.open();
    expect(sheet.cover()).toBeCloseTo(400 * 0.52 + 40);
  });

  it("covers nothing when wide, or when the Inspector is hidden", () => {
    const wide = setup(1200);
    wide.sheet.open();
    expect(wide.sheet.isNarrow()).toBe(false);
    expect(wide.sheet.cover()).toBe(0);
    const narrow = setup(700);
    narrow.sheet.open();
    narrow.inspector.hidden = true;
    expect(narrow.sheet.cover()).toBe(0);
  });

  it("reads a pixel max-height, or falls back to the current height", () => {
    const px = setup(700, "180px");
    px.sheet.open();
    expect(px.sheet.cover()).toBe(180);
    const none = setup(700, "none");
    none.sheet.open();
    expect(none.sheet.cover()).toBe(120);
  });
});
