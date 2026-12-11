// The arithmetic behind the slides and the picture viewer, kept free of the DOM so it can be
// unit-tested; pictures.ts wires it to the page.
import type { Box } from "../lib/backdrop";

/** A zoom level and the stage's scroll offset, in CSS pixels. */
export interface View {
  scale: number;
  left: number;
  top: number;
}

/** `i` held to a slide index, 0 to `count - 1`. */
export const clampIndex = (i: number, count: number) => Math.max(0, Math.min(count - 1, i));

/** The slide a strip scrolled to `left` shows: every slide is one strip wide. */
export const slideAt = (left: number, width: number, count: number) =>
  clampIndex(Math.round(left / (width || 1)), count);

/** The step an arrow key moves: 1 for ArrowRight, -1 for ArrowLeft, 0 for any other key. */
export const arrowStep = (key: string) => (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0);

/** The viewer's counter, such as "2 of 5". */
export const countLabel = (at: number, count: number, framed: boolean) =>
  `${at + 1} of ${count}${framed ? ", backdrop cropped" : ""}`;

/**
 * Zoom from `k` to `scale`, keeping the stage point (x, y) under the pointer.
 * The picture's box is `scale` times the stage, so 1 shows the whole picture.
 */
export const zoomView = (
  scale: number,
  k: number,
  scrollLeft: number,
  scrollTop: number,
  x: number,
  y: number,
): View => ({
  scale,
  left: (scrollLeft + x) * (scale / k) - x,
  top: (scrollTop + y) * (scale / k) - y,
});

/** The zoom a click on the picture asks for: half as much again, at least 2.5 and at most 6. */
export const clickZoom = (k: number) => Math.min(Math.max(2.5, k * 1.5), 6);

/**
 * The view that fills about 88% of a W by H stage with `box`, centred, at no more than 3 times
 * the fit. `ratio` is the picture's width over its height. Null when that gains less than 1.15
 * times, so the whole picture stays in view.
 */
export function frameView(box: Box, ratio: number, W: number, H: number): View | null {
  const fw = Math.min(W, H * ratio);
  const fh = fw / ratio;
  const scale = Math.min((0.88 * W) / (box.w * fw), (0.88 * H) / (box.h * fh), 3);
  if (scale < 1.15) return null;
  const [dw, dh] = [scale * fw, scale * fh];
  return {
    scale,
    left: (scale * W - dw) / 2 + (box.x + box.w / 2) * dw - W / 2,
    top: (scale * H - dh) / 2 + (box.y + box.h / 2) * dh - H / 2,
  };
}

/**
 * What a touch that moved (dx, dy) pixels does: a sideways swipe steps 1 (to the next picture)
 * or -1, a swipe down closes the viewer, as in a phone's own photo viewer, and anything else is null.
 */
export function swipe(dx: number, dy: number): 1 | -1 | "close" | null {
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) return dx < 0 ? 1 : -1;
  if (dy > 80 && dy > Math.abs(dx) * 1.5) return "close";
  return null;
}

/**
 * The copy the viewer shows first, so it appears at once. Without a separate original the link is
 * the stored `src`: show that, not the strip's smaller srcset copy, so the viewer makes one
 * request and isn't blurry. Otherwise the copy the strip already loaded.
 */
export const previewSrc = (link: string | undefined, src: string, currentSrc: string) =>
  link === src ? src : currentSrc || src;
