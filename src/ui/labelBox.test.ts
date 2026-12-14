import { describe, expect, it } from "vitest";
import { createLabelBoxer, estimateTextWidth, wrapLabel } from "./labelBox";

/** Every character is `fontSize / 2` wide, so widths are easy to reason about. */
const halfEm = (text: string, fontSize: number): number => text.length * fontSize / 2;

describe("wrapLabel", () => {
  it("keeps explicit line breaks and wraps long lines at spaces", () => {
    // 10px font: each character is 5px, so 60px holds 12 characters.
    expect(wrapLabel("alpha beta gamma\nx", 60, 10, halfEm)).toEqual(["alpha beta", "gamma", "x"]);
  });

  it("puts a word wider than the limit on its own line instead of cutting it", () => {
    expect(wrapLabel("a verylongwordindeed b", 40, 10, halfEm)).toEqual(["a", "verylongwordindeed", "b"]);
  });
});

describe("createLabelBoxer", () => {
  const box = createLabelBoxer({ maxWidth: 60, padding: 10 }, halfEm);

  it("sizes a node to its widest line and line count, plus padding", () => {
    expect(box("alpha beta gamma\nx", 10)).toEqual({ width: 50 + 20, height: 3 * 10 + 20 });
  });

  it("never returns an empty box, so an unlabeled node still takes up space", () => {
    const empty = box("", 11);
    expect(empty.width).toBeGreaterThan(0);
    expect(empty.height).toBeGreaterThan(0);
  });

  it("measures each text and size once", () => {
    let calls = 0;
    const counted = createLabelBoxer({ maxWidth: 60, padding: 10 }, (text, size) => {
      calls += 1;
      return halfEm(text, size);
    });
    counted("alpha beta", 10);
    const first = calls;
    counted("alpha beta", 10);
    expect(calls).toBe(first);
  });
});

describe("estimateTextWidth", () => {
  it("counts wide (CJK) characters as a full em and others as roughly half", () => {
    expect(estimateTextWidth("部品", 10)).toBe(20);
    expect(estimateTextWidth("ab", 10)).toBeCloseTo(12);
  });
});
