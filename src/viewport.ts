export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.5;
export const DEFAULT_ZOOM = 1;

const NORMAL_READABLE_FLOOR = 0.8;
const LARGE_GRAPH_READABLE_FLOOR = 0.6;
const LARGE_GRAPH_THRESHOLD = 40;
const ZOOM_FACTOR = 1.2;

export function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

export function readableFitZoom(fittedZoom: number, nodeCount: number): number {
  const floor = nodeCount >= LARGE_GRAPH_THRESHOLD ? LARGE_GRAPH_READABLE_FLOOR : NORMAL_READABLE_FLOOR;
  return clampZoom(Math.max(fittedZoom, floor));
}

export function zoomStep(current: number, direction: "in" | "out"): number {
  return clampZoom(current * (direction === "in" ? ZOOM_FACTOR : 1 / ZOOM_FACTOR));
}

export function zoomLabel(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export interface FitRequest {
  /** The drawing's bounding box, in model coordinates. */
  box: { x1: number; y1: number; x2: number; y2: number };
  /** The canvas size, in pixels. */
  width: number;
  height: number;
  padding: number;
  /** Pixels at the bottom of the canvas covered by an overlay (the narrow Inspector). */
  coverBottom: number;
  nodeCount: number;
  /** Raise the zoom to the readable floor (default true). */
  readable?: boolean;
}

/** Room the fit always keeps, however much an overlay claims. */
const MIN_VISIBLE_HEIGHT = 80;

/**
 * Where to zoom and pan so the box fits the part of the canvas nothing
 * covers, at a readable zoom: `cy.fit` plus the readable floor, but with the
 * covered strip at the bottom left out.
 */
export function fitViewport(request: FitRequest): { zoom: number; pan: { x: number; y: number } } {
  const { box, width, padding, nodeCount } = request;
  const visibleHeight = Math.max(MIN_VISIBLE_HEIGHT, request.height - Math.max(0, request.coverBottom));
  const boxWidth = Math.max(1, box.x2 - box.x1);
  const boxHeight = Math.max(1, box.y2 - box.y1);
  const fitted = Math.min((width - 2 * padding) / boxWidth, (visibleHeight - 2 * padding) / boxHeight);
  const zoom = request.readable === false ? clampZoom(fitted) : readableFitZoom(clampZoom(fitted), nodeCount);
  const centerX = (box.x1 + box.x2) / 2;
  const centerY = (box.y1 + box.y2) / 2;
  return { zoom, pan: { x: width / 2 - centerX * zoom, y: visibleHeight / 2 - centerY * zoom } };
}

/**
 * Vertical pan that brings a card into the strip between the canvas's top
 * edge and a cover starting at `visibleBottom`: up from under the cover, or
 * down from past the top, without pushing it out the other side.
 */
export function revealOffset(card: { top: number; bottom: number }, visibleBottom: number, padding: number): number {
  const below = card.bottom + padding - visibleBottom;
  if (below > 0) {
    const lift = Math.min(below, card.top - padding);
    return lift > 0 ? -lift : 0;
  }
  const above = padding - card.top;
  if (above > 0) {
    const lower = Math.min(above, -below);
    return lower > 0 ? lower : 0;
  }
  return 0;
}
