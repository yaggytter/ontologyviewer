import { describe, expect, it } from "vitest";
import type { ExploredNode, ExploredView } from "./exploreTriples";
import {
  anchorsForNewNodes,
  explorationCardLabel,
  explorationElements,
  MAX_CARD_ROWS,
  ringPositions,
  ringRadius,
} from "./explorationElements";

function node(partial: Partial<ExploredNode> & { id: string }): ExploredNode {
  return {
    label: partial.id,
    kind: "individual",
    comment: "",
    rows: [],
    typeChips: [],
    isRoot: false,
    isExpanded: false,
    hiddenNeighborCount: 0,
    ...partial,
  };
}

describe("explorationCardLabel", () => {
  it("shows the name, type chips, a few rows and the hidden neighbor count", () => {
    const rows = Array.from({ length: MAX_CARD_ROWS + 2 }, (_, i) => `p${i}: v`);
    const label = explorationCardLabel(
      node({ id: "a", label: "Alice", typeChips: [{ id: "P", label: "Person", explorable: true }], rows, hiddenNeighborCount: 3 }),
    );
    expect(label.split("\n")).toEqual(["Alice", "«Person»", ...rows.slice(0, MAX_CARD_ROWS), "… +2", "(+3)"]);
  });

  it("does not advertise hidden neighbors on an expanded node", () => {
    expect(explorationCardLabel(node({ id: "a", isExpanded: true, hiddenNeighborCount: 2 }))).toBe("a");
  });
});

describe("explorationElements", () => {
  it("marks the root and draws a collapsed group as its own node", () => {
    const view: ExploredView = {
      nodes: [node({ id: "a", isRoot: true }), node({ id: "b" })],
      edges: [{ id: "e1", source: "a", target: "b", predicate: "p", predicateLabel: "p" }],
      groups: [{ id: "group:in|q|a", ownerId: "a", direction: "in", predicateLabel: "q", count: 12 }],
    };
    const elements = explorationElements(view, { groupLabel: "+{0} more: {1}" });
    expect(elements.find((e) => e.data.id === "a")?.classes).toBe("root");
    expect(elements.find((e) => e.data.id === "b")?.classes).toBe("");
    expect(elements.find((e) => e.data.id === "e1")?.data.edgeLabel).toBe("p");
    expect(elements.find((e) => e.data.id === "group:in|q|a")?.data.tripleLabel).toBe("+12 more: q");
    // An incoming group points at its owner.
    expect(elements.find((e) => e.data.id === "group:in|q|a|edge")?.data).toMatchObject({ source: "group:in|q|a", target: "a" });
  });
});

describe("anchorsForNewNodes", () => {
  it("hangs each new node off a drawn neighbor", () => {
    const anchors = anchorsForNewNodes(
      [
        { data: { id: "e1", source: "a", target: "n1" } },
        { data: { id: "e2", source: "n2", target: "a" } },
        { data: { id: "e3", source: "n1", target: "n2" } },
      ],
      new Set(["a"]),
    );
    expect([...anchors]).toEqual([
      ["n1", "a"],
      ["n2", "a"],
    ]);
  });
});

describe("ringPositions", () => {
  it("places positions on a ring around the center", () => {
    const [top, right] = ringPositions({ x: 0, y: 0 }, 4, 100);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-100);
    expect(right.x).toBeCloseTo(100);
  });
});

describe("ringRadius", () => {
  it("clears the center card and the largest neighbor", () => {
    expect(ringRadius(100, [50])).toBe(100 + 50 + 120);
  });

  it("grows with the number of cards so they fit side by side", () => {
    const many = Array.from({ length: 20 }, () => 100);
    expect(ringRadius(100, many)).toBeGreaterThan((20 * 200) / (2 * Math.PI));
  });

  it("is zero without neighbors", () => {
    expect(ringRadius(100, [])).toBe(0);
  });
});

describe("explorationElements labels", () => {
  it("writes a predicate label containing $ patterns as is", () => {
    const view: ExploredView = {
      nodes: [node({ id: "a", isRoot: true })],
      edges: [],
      groups: [{ id: "group:out|p|a", ownerId: "a", direction: "out", predicateLabel: "cost $& tax", count: 9 }],
    };
    const elements = explorationElements(view, { groupLabel: "+{0} more: {1}" });
    expect(elements.find((e) => e.data.id === "group:out|p|a")?.data.tripleLabel).toBe("+9 more: cost $& tax");
  });
});
