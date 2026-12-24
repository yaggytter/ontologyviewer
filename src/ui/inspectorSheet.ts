/**
 * The Inspector at narrow widths, where the stylesheet turns it into a sheet
 * over the bottom of the diagram. It starts collapsed so the first drawing is
 * not half hidden, opens when the reader selects or picks something, and
 * tells fits how much of the canvas it covers. At wide widths it is a side
 * column: the collapsed class has no effect there, and nothing is covered.
 */

/** Below this root width the stylesheet's `@container (max-width: 759px)` applies. */
export const NARROW_WIDTH = 760;
export const COLLAPSED_CLASS = "ov-inspector-collapsed";

export interface InspectorSheet {
  /** Shows the sheet (a reader's selection or pick). */
  open: () => void;
  /** Hides the sheet, without moving the diagram. */
  collapse: () => void;
  isCollapsed: () => boolean;
  /** Whether the root is narrow right now; read at the moment, not from a resize callback. */
  isNarrow: () => boolean;
  /** Pixels at the bottom of the canvas the open sheet may cover; 0 when wide or collapsed. */
  cover: () => number;
}

/** `graph` is the canvas the sheet lies over; it may reach below the sheet (under the stats bar). */
export function createInspectorSheet(root: HTMLElement, inspector: HTMLElement, graph: HTMLElement): InspectorSheet {
  const isCollapsed = (): boolean => inspector.classList.contains(COLLAPSED_CLASS);
  const isNarrow = (): boolean => contentWidth(root) < NARROW_WIDTH;
  inspector.classList.add(COLLAPSED_CLASS);
  return {
    open: () => inspector.classList.remove(COLLAPSED_CLASS),
    collapse: () => inspector.classList.add(COLLAPSED_CLASS),
    isCollapsed,
    isNarrow,
    cover(): number {
      if (!isNarrow() || isCollapsed() || inspector.hidden) return 0;
      // The sheet hangs from its parent's bottom edge; the canvas may end lower.
      const parentBottom = inspector.parentElement?.getBoundingClientRect().bottom ?? 0;
      const sheetTop = parentBottom - sheetHeight(inspector);
      return Math.max(0, graph.getBoundingClientRect().bottom - sheetTop);
    },
  };
}

/** The width a container query on the root measures: inside its border and padding. */
function contentWidth(root: HTMLElement): number {
  const style = root.ownerDocument.defaultView?.getComputedStyle(root);
  const padding = (Number.parseFloat(style?.paddingLeft ?? "") || 0) + (Number.parseFloat(style?.paddingRight ?? "") || 0);
  return root.clientWidth - padding;
}

/**
 * The sheet's largest height, from its own `max-height`, so a fit made while
 * the sheet is still being refilled already leaves room for its full size.
 */
function sheetHeight(inspector: HTMLElement): number {
  const current = inspector.getBoundingClientRect().height;
  const view = inspector.ownerDocument.defaultView;
  const maxHeight = view?.getComputedStyle(inspector).maxHeight ?? "";
  const parentHeight = inspector.parentElement?.getBoundingClientRect().height ?? 0;
  if (maxHeight.endsWith("%")) return Math.max(current, (parentHeight * Number.parseFloat(maxHeight)) / 100);
  if (maxHeight.endsWith("px")) return Math.max(current, Number.parseFloat(maxHeight));
  return current;
}
