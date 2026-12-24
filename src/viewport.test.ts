import { describe, it, expect } from "vitest";
import { clampZoom, fitViewport, readableFitZoom, revealOffset, zoomStep, zoomLabel, MIN_ZOOM, MAX_ZOOM } from "./viewport";

describe("viewport", () => {
  describe("clampZoom", () => {
    it("clamps to MIN_ZOOM", () => {
      expect(clampZoom(0.1)).toBe(MIN_ZOOM);
    });
    it("clamps to MAX_ZOOM", () => {
      expect(clampZoom(5)).toBe(MAX_ZOOM);
    });
    it("passes through valid values", () => {
      expect(clampZoom(1)).toBe(1);
    });
  });

  describe("readableFitZoom", () => {
    it("enforces floor for small graphs", () => {
      expect(readableFitZoom(0.5, 10)).toBe(0.8);
    });
    it("uses lower floor for large graphs", () => {
      expect(readableFitZoom(0.5, 50)).toBe(0.6);
    });
    it("does not exceed MAX_ZOOM", () => {
      expect(readableFitZoom(5, 10)).toBe(MAX_ZOOM);
    });
  });

  describe("zoomStep", () => {
    it("zooms in by factor", () => {
      const result = zoomStep(1, "in");
      expect(result).toBeGreaterThan(1);
    });
    it("zooms out by factor", () => {
      const result = zoomStep(1, "out");
      expect(result).toBeLessThan(1);
    });
    it("respects bounds", () => {
      expect(zoomStep(MIN_ZOOM, "out")).toBe(MIN_ZOOM);
      expect(zoomStep(MAX_ZOOM, "in")).toBe(MAX_ZOOM);
    });
  });

  describe("zoomLabel", () => {
    it("formats as percentage", () => {
      expect(zoomLabel(1)).toBe("100%");
      expect(zoomLabel(0.5)).toBe("50%");
      expect(zoomLabel(1.5)).toBe("150%");
    });
  });
});

describe("fitViewport", () => {
  const box = { x1: -100, y1: -50, x2: 100, y2: 50 }; // 200 x 100, centered on 0,0

  it("fits and centers like cy.fit when nothing covers the canvas", () => {
    const fit = fitViewport({ box, width: 800, height: 400, padding: 40, coverBottom: 0, nodeCount: 3 });
    // min((800-80)/200, (400-80)/100) = min(3.6, 3.2) → clamped to MAX_ZOOM
    expect(fit.zoom).toBe(2.5);
    expect(fit.pan).toEqual({ x: 400, y: 200 });
  });

  it("fits into the part above a bottom sheet, centered there", () => {
    const fit = fitViewport({ box: { x1: 0, y1: 0, x2: 400, y2: 400 }, width: 800, height: 600, padding: 20, coverBottom: 300, nodeCount: 3 });
    // visible height 300: min((800-40)/400, (300-40)/400) = 0.65 → readable floor 0.8
    expect(fit.zoom).toBe(0.8);
    // box center (200, 200) lands on the visible center (400, 150)
    expect(fit.pan).toEqual({ x: 400 - 200 * 0.8, y: 150 - 200 * 0.8 });
  });

  it("never covers more than leaves room to draw", () => {
    const fit = fitViewport({ box, width: 400, height: 300, padding: 20, coverBottom: 5000, nodeCount: 3 });
    expect(Number.isFinite(fit.zoom)).toBe(true);
    expect(fit.zoom).toBeGreaterThan(0);
  });

  it("uses the lower readable floor for large graphs", () => {
    const fit = fitViewport({ box: { x1: 0, y1: 0, x2: 10_000, y2: 10_000 }, width: 800, height: 600, padding: 20, coverBottom: 0, nodeCount: 50 });
    expect(fit.zoom).toBe(0.6);
  });
});

describe("revealOffset", () => {
  it("leaves a card that is already above the cover alone", () => {
    expect(revealOffset({ top: 20, bottom: 60 }, 200, 12)).toBe(0);
  });

  it("lifts a covered card to just above the cover", () => {
    expect(revealOffset({ top: 150, bottom: 230 }, 200, 12)).toBe(-42);
  });

  it("lowers a card cut off at the top, as far as the cover allows", () => {
    expect(revealOffset({ top: -30, bottom: 20 }, 200, 12)).toBe(42);
    expect(revealOffset({ top: -30, bottom: 170 }, 200, 12)).toBe(18);
    expect(revealOffset({ top: -30, bottom: 190 }, 200, 12)).toBe(0);
  });

  it("never lifts a card's top past the top of the canvas", () => {
    expect(revealOffset({ top: 30, bottom: 260 }, 200, 12)).toBe(-18);
    expect(revealOffset({ top: 5, bottom: 400 }, 200, 12)).toBe(0);
  });
});
