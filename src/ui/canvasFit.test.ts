import { describe, expect, it, vi } from "vitest";
import cytoscape from "cytoscape";
import { createCanvasFit, FIT_PADDING } from "./canvasFit";

/** A headless core reporting a fixed canvas size, with two 40×20 cards. */
function core(width = 800, height = 400): cytoscape.Core {
  const instance = cytoscape({
    headless: true,
    styleEnabled: true,
    style: [{ selector: "node", style: { width: 40, height: 20 } }],
    elements: [
      { data: { id: "a" }, position: { x: 0, y: 0 } },
      { data: { id: "b" }, position: { x: 400, y: 200 } },
    ],
  });
  vi.spyOn(instance, "width").mockReturnValue(width);
  vi.spyOn(instance, "height").mockReturnValue(height);
  return instance;
}

describe("createCanvasFit", () => {
  it("fits the whole drawing into the canvas when nothing covers it", () => {
    const cy = core();
    createCanvasFit(() => 0).fitReadable(cy);
    const box = cy.elements().renderedBoundingBox();
    expect(box.x1).toBeGreaterThanOrEqual(FIT_PADDING - 1);
    expect(box.y2).toBeLessThanOrEqual(400 - FIT_PADDING + 1);
  });

  it("fits above the covered strip", () => {
    const cy = core();
    createCanvasFit(() => 200).fitTo(cy, cy.elements(), 10, false);
    expect(cy.elements().renderedBoundingBox().y2).toBeLessThanOrEqual(201);
  });

  it("only raises an unreadable zoom when not recalculating", () => {
    const cy = core();
    cy.zoom(0.4);
    createCanvasFit(() => 0).fitReadable(cy, false);
    expect(cy.zoom()).toBeCloseTo(0.8);
    cy.zoom(1.5);
    createCanvasFit(() => 0).fitReadable(cy, false);
    expect(cy.zoom()).toBe(1.5);
  });

  it("pans the selected card up out from under the cover, keeping the zoom", () => {
    const cy = core();
    cy.viewport({ zoom: 1, pan: { x: 100, y: 100 } }); // b's card spans y 290–310
    const zoom = cy.zoom();
    cy.getElementById("b").select();
    createCanvasFit(() => 200).reveal(cy, "b");
    expect(cy.zoom()).toBe(zoom);
    expect(cy.getElementById("b").renderedBoundingBox().y2).toBeLessThanOrEqual(200);
  });

  it("does nothing without a core, a card or a cover", () => {
    const fit = createCanvasFit(() => 0);
    expect(() => fit.fitReadable(undefined)).not.toThrow();
    expect(() => fit.reveal(undefined, "a")).not.toThrow();
    const cy = core();
    const before = { ...cy.pan() };
    fit.reveal(cy, "b");
    createCanvasFit(() => 200).reveal(cy, "missing");
    expect(cy.pan()).toEqual(before);
  });
});
