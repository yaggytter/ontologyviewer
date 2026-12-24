import { describe, expect, it, vi } from "vitest";
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import { parseTurtle } from "../rdf/parser";
import { buildGraphModel } from "../rdf/graphModel";
import { buildExplorationIndex, exploreView } from "./exploreTriples";
import { drawExploration, type ExplorationDrawingDeps } from "./explorationDrawing";
import type { ExplorationState } from "./exploration";

cytoscape.use(fcose);

const EX = "http://ex.org/";
const index = buildExplorationIndex(
  buildGraphModel(parseTurtle(`@prefix ex: <${EX}> . ex:a ex:p ex:b , ex:c . ex:b ex:p ex:d . ex:x ex:p ex:y .`, EX).quads),
  { showSchemaStatements: false },
);

function deps(state: ExplorationState, saved: Record<string, { x: number; y: number }> = {}): ExplorationDrawingDeps {
  return {
    view: exploreView(index, state),
    groupLabel: "+{0} more: {1}",
    savedPositions: () => saved,
    fitReadable: vi.fn(),
    persistPositions: vi.fn(),
  };
}

describe("drawExploration", () => {
  it("puts the root in the middle and its neighbors on a ring", () => {
    const cy = cytoscape({ headless: true });
    const first = deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] });
    drawExploration(cy, true, first);
    expect(cy.nodes().map((n) => n.id()).sort()).toEqual([`${EX}a`, `${EX}b`, `${EX}c`]);
    expect(cy.getElementById(`${EX}a`).position()).toEqual({ x: 0, y: 0 });
    expect(cy.getElementById(`${EX}b`).position()).not.toEqual({ x: 0, y: 0 });
    expect(first.persistPositions).toHaveBeenCalled();
  });

  it("restores saved positions, root included", () => {
    const cy = cytoscape({ headless: true });
    drawExploration(cy, true, deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] }, { [`${EX}a`]: { x: 5, y: 6 }, [`${EX}c`]: { x: 70, y: 80 } }));
    expect(cy.getElementById(`${EX}a`).position()).toEqual({ x: 5, y: 6 });
    expect(cy.getElementById(`${EX}c`).position()).toEqual({ x: 70, y: 80 });
  });

  it("does not restore a saved position onto a card already placed there", () => {
    // Separate drawings laid out from scratch each start at the origin, so
    // their saved positions can coincide.
    const cy = cytoscape({ headless: true });
    const saved = { [`${EX}a`]: { x: 0, y: 0 }, [`${EX}b`]: { x: 0, y: 0 }, [`${EX}c`]: { x: 0, y: -150 } };
    drawExploration(cy, true, deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] }, saved));
    const spots = new Set(cy.nodes().map((n) => `${Math.round(n.position().x)},${Math.round(n.position().y)}`));
    expect(spots.size).toBe(3);
    expect(cy.getElementById(`${EX}c`).position()).toEqual({ x: 0, y: -150 });
  });

  it("keeps drawn nodes in place and adds only the new ones", () => {
    const cy = cytoscape({ headless: true });
    drawExploration(cy, true, deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] }));
    const before = { ...cy.getElementById(`${EX}a`).position() };
    drawExploration(cy, false, deps({ rootId: `${EX}a`, expandedIds: [`${EX}b`], revealedGroupIds: [] }));
    expect(cy.nodes().map((n) => n.id())).toContain(`${EX}d`);
    expect(cy.getElementById(`${EX}a`).position()).toEqual(before);
    expect(cy.getElementById(`${EX}b`).hasClass("expanded")).toBe(true);

    drawExploration(cy, false, deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] }));
    expect(cy.nodes().map((n) => n.id())).not.toContain(`${EX}d`);
  });

  it("lays out from scratch when a new root shares nothing with the drawing", () => {
    const cy = cytoscape({ headless: true });
    drawExploration(cy, true, deps({ rootId: `${EX}x`, expandedIds: [], revealedGroupIds: [] }));
    drawExploration(cy, false, deps({ rootId: `${EX}a`, expandedIds: [], revealedGroupIds: [] }));
    expect(cy.nodes().map((n) => n.id()).sort()).toEqual([`${EX}a`, `${EX}b`, `${EX}c`]);
    const spots = new Set(cy.nodes().map((n) => `${Math.round(n.position().x)},${Math.round(n.position().y)}`));
    expect(spots.size).toBe(3);
  });
});
