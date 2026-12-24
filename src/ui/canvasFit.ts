/**
 * Fitting the diagram, and keeping the selected card in sight, around the
 * narrow Inspector sheet. Pure geometry lives in viewport.ts; this applies it
 * to a Cytoscape core.
 */
import type cytoscape from "cytoscape";
import { fitViewport, readableFitZoom, revealOffset } from "../viewport";

/** Space kept around the whole drawing by a full fit. */
export const FIT_PADDING = 42;
/** Space kept around a focused neighborhood. */
export const FOCUS_PADDING = 70;
/** Space kept between a revealed card and the narrow Inspector sheet. */
const REVEAL_PADDING = 12;

export interface CanvasFit {
  /** Fits the whole drawing at a readable zoom; `recalculate: false` keeps a restored viewport, only raising an unreadable zoom. */
  fitReadable: (core: cytoscape.Core | undefined, recalculate?: boolean) => void;
  /** Fits `elements` into the part of the canvas the sheet does not cover; `readable` raises the zoom to the readable floor. */
  fitTo: (core: cytoscape.Core, elements: cytoscape.CollectionReturnValue, padding: number, readable?: boolean) => void;
  /** Pans a card into the part of the canvas the sheet leaves; the zoom stays. */
  reveal: (core: cytoscape.Core | undefined, id: string) => void;
}

/** `cover` gives the pixels at the bottom of the canvas the sheet covers now. */
export function createCanvasFit(cover: () => number): CanvasFit {
  const reveal = (core: cytoscape.Core | undefined, id: string): void => {
    const node = core?.getElementById(id);
    if (!core || !node || node.empty()) return;
    const covered = cover();
    if (covered === 0) return;
    const box = node.renderedBoundingBox();
    const dy = revealOffset({ top: box.y1, bottom: box.y2 }, core.height() - covered, REVEAL_PADDING);
    if (dy !== 0) core.panBy({ x: 0, y: dy });
  };

  const fitTo = (core: cytoscape.Core, elements: cytoscape.CollectionReturnValue, padding: number, readable = true): void => {
    if (elements.empty()) return;
    core.viewport(fitViewport({
      box: elements.boundingBox(),
      width: core.width(),
      height: core.height(),
      padding,
      coverBottom: cover(),
      nodeCount: core.nodes().length,
      readable,
    }));
    const selected = core.nodes(":selected").first();
    if (selected.nonempty()) reveal(core, selected.id());
  };

  const fitReadable = (core: cytoscape.Core | undefined, recalculate = true): void => {
    if (!core || core.elements().empty()) return;
    if (recalculate) return fitTo(core, core.elements(), FIT_PADDING);
    const readable = readableFitZoom(core.zoom(), core.nodes().length);
    if (readable > core.zoom()) {
      core.zoom(readable);
      core.center(core.elements());
    }
  };

  return { fitReadable, fitTo, reveal };
}
