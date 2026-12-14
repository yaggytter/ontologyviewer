/**
 * Node sizes for the triples view, computed from the label instead of
 * Cytoscape's deprecated `width: "label"`. Since cytoscape 3.35 a node sized
 * that way can be judged as taking up no space before its label is measured,
 * and that verdict is shared by every node with the same style, so their
 * edges are never drawn.
 */

export interface LabelBox {
  width: number;
  height: number;
}

export interface LabelBoxOptions {
  /** Where the label wraps; matches the stylesheet's `text-max-width`. */
  maxWidth: number;
  /** Room between the text and the border, on every side. */
  padding: number;
}

/** Width in pixels of `text` drawn at `fontSize`. */
export type MeasureText = (text: string, fontSize: number) => number;

/** Font family the stylesheet draws labels with, so measurements match. */
export const LABEL_FONT_FAMILY = "Helvetica Neue, Helvetica, Arial, sans-serif";

const WIDE_CHARACTER = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u;
const NARROW_CHARACTER_EM = 0.6;

/** Splits a label the way Cytoscape's `text-wrap: wrap` does: at line breaks, then at spaces. */
export function wrapLabel(text: string, maxWidth: number, fontSize: number, measure: MeasureText): string[] {
  return text.split("\n").flatMap((line) => wrapLine(line, maxWidth, fontSize, measure));
}

function wrapLine(line: string, maxWidth: number, fontSize: number, measure: MeasureText): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of line.split(" ").filter((part) => part.length > 0)) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(candidate, fontSize) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  return [...lines, current];
}

/** Returns a cached function that sizes a node for its label. */
export function createLabelBoxer(options: LabelBoxOptions, measure: MeasureText): (text: string, fontSize: number) => LabelBox {
  const cache = new Map<string, LabelBox>();
  return (text, fontSize) => {
    const key = `${fontSize}\u0000${text}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const lines = wrapLabel(text, options.maxWidth, fontSize, measure);
    const widest = Math.max(fontSize, ...lines.map((line) => measure(line, fontSize)));
    const box = {
      width: Math.ceil(widest) + options.padding * 2,
      height: Math.ceil(lines.length * fontSize) + options.padding * 2,
    };
    cache.set(key, box);
    return box;
  };
}

/** A rough width when no canvas is available (tests, very old browsers). */
export function estimateTextWidth(text: string, fontSize: number): number {
  let ems = 0;
  for (const character of text) ems += WIDE_CHARACTER.test(character) ? 1 : NARROW_CHARACTER_EM;
  return ems * fontSize;
}

/** Measures with a canvas 2D context, falling back to an estimate. */
export function canvasTextMeasurer(doc: Document | undefined): MeasureText {
  let context: CanvasRenderingContext2D | null = null;
  try {
    context = doc?.createElement("canvas").getContext("2d") ?? null;
  } catch {
    context = null;
  }
  if (!context) return estimateTextWidth;
  const measuring = context;
  return (text, fontSize) => {
    measuring.font = `${fontSize}px ${LABEL_FONT_FAMILY}`;
    return measuring.measureText(text).width;
  };
}
