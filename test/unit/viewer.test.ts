import { describe, expect, it } from "vitest";
import {
  arrowStep,
  clampIndex,
  clickZoom,
  countLabel,
  frameView,
  previewSrc,
  slideAt,
  swipe,
  zoomView,
} from "../../src/components/viewer";

describe("slides", () => {
  it.each([
    [-1, 0],
    [0, 0],
    [2, 2],
    [4, 4],
    [5, 4],
  ])("clampIndex(%i) of 5 is %i", (i, want) => expect(clampIndex(i, 5)).toBe(want));

  it.each([
    [0, 400, 0],
    [190, 400, 0],
    [210, 400, 1],
    [800, 400, 2],
    [5000, 400, 2],
    // a strip not laid out yet has no width; the first slide is current
    [0, 0, 0],
  ])("scrolled %i in a %i-wide strip shows slide %i of 3", (left, width, want) =>
    expect(slideAt(left, width, 3)).toBe(want),
  );

  it.each([
    ["ArrowRight", 1],
    ["ArrowLeft", -1],
    ["ArrowUp", 0],
    ["Enter", 0],
  ])("%s steps %i", (key, want) => expect(arrowStep(key)).toBe(want));

  it("counts from 1 and says when the backdrop is cropped", () => {
    expect(countLabel(0, 5, false)).toBe("1 of 5");
    expect(countLabel(4, 5, true)).toBe("5 of 5, backdrop cropped");
  });
});

describe("zoom", () => {
  it("keeps the point under the pointer in place", () => {
    const view = zoomView(2, 1, 0, 0, 100, 50);
    // the stage point (100, 50) was picture point (100, 50); at 2x it is (200, 100)
    expect(view).toEqual({ scale: 2, left: 100, top: 50 });
    expect(zoomView(3, 2, view.left, view.top, 100, 50)).toEqual({ scale: 3, left: 200, top: 100 });
  });

  it("zooms back to the fit with no offset", () => {
    expect(zoomView(1, 2, 100, 50, 100, 50)).toEqual({ scale: 1, left: 0, top: 0 });
  });

  it.each([
    [1, 2.5],
    [2, 3],
    [3, 4.5],
    [5, 6],
  ])("a click at %ix zooms to %ix", (k, want) => expect(clickZoom(k)).toBe(want));
});

describe("frameView", () => {
  it("centres a small subject at no more than 3x", () => {
    const view = frameView({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, 1, 800, 800);
    expect(view).toEqual({ scale: 3, left: 800, top: 800 });
  });

  it("fills 88% of the stage with a mid-sized subject", () => {
    const view = frameView({ x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, 1, 800, 800);
    expect(view?.scale).toBeCloseTo(2.2);
    // the subject's centre lands on the stage's centre
    expect(view?.left).toBeCloseTo((2.2 * 800) / 2 - 400);
    expect(view?.top).toBeCloseTo((2.2 * 800) / 2 - 400);
  });

  it("frames a wide picture letterboxed in a tall stage", () => {
    // a 2:1 picture fits 400 by 200 in a 400 by 800 stage; the subject is a quarter of each side
    const view = frameView({ x: 0, y: 0, w: 0.25, h: 0.25 }, 2, 400, 800);
    expect(view?.scale).toBe(3);
    const [dw, dh] = [1200, 600];
    expect(view?.left).toBeCloseTo((3 * 400 - dw) / 2 + 0.125 * dw - 200);
    expect(view?.top).toBeCloseTo((3 * 800 - dh) / 2 + 0.125 * dh - 400);
  });

  it.each([
    ["the whole picture", { x: 0, y: 0, w: 1, h: 1 }],
    ["a subject that gains less than 1.15x", { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }],
  ])("leaves %s in view", (_, box) => expect(frameView(box, 1, 800, 600)).toBeNull());
});

describe("swipe", () => {
  it.each([
    [-60, 0, 1],
    [60, 10, -1],
    [-51, 30, 1],
    [40, 0, null],
    [60, 50, null],
    [60, 45, null],
    [0, 90, "close"],
    [30, 81, "close"],
    [60, 85, null],
    [0, -120, null],
    [0, 0, null],
  ] as const)("a move of (%i, %i) is %s", (dx, dy, want) => expect(swipe(dx, dy)).toBe(want));
});

describe("previewSrc", () => {
  const src = "https://images.example.org/a.jpg";
  it("shows the stored src when the link is that same file", () =>
    expect(previewSrc(src, src, "https://images.example.org/a-640.jpg")).toBe(src));
  it("shows the copy the strip loaded when the link is a separate original", () =>
    expect(previewSrc("https://images.example.org/full.tif", src, "https://images.example.org/a-640.jpg")).toBe(
      "https://images.example.org/a-640.jpg",
    ));
  it.each([
    ["no link", undefined],
    ["a separate original", "https://images.example.org/full.tif"],
  ])("falls back to src before the strip loads anything, with %s", (_, link) =>
    expect(previewSrc(link, src, "")).toBe(src),
  );
});
