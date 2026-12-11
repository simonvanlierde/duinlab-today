// The slides and the picture viewer, run by Pictures.astro. The arithmetic is in viewer.ts.
import { type Box, backdropBox } from "../lib/backdrop";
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
} from "./viewer";

// Arrows and dots are built here, so a page without JavaScript has no dead buttons.
const strip = document.querySelector<HTMLElement>("[data-slides]");
const slides = strip ? [...strip.querySelectorAll<HTMLElement>(".slide")] : [];
if (strip && slides.length > 1) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const last = slides.length - 1;
  const current = () => slideAt(strip.scrollLeft, strip.clientWidth, slides.length);
  const go = (i: number) =>
    strip.scrollTo({
      left: clampIndex(i, slides.length) * strip.clientWidth,
      behavior: reduce.matches ? "auto" : "smooth",
    });
  const button = (cls: string, label: string, text: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.setAttribute("aria-label", label);
    b.textContent = text;
    return b;
  };
  const prev = button("arrow prev", "Previous picture", "Previous");
  const next = button("arrow next", "Next picture", "Next");
  const dots = document.createElement("div");
  dots.className = "dots";
  const dot = slides.map((_, i) => {
    const d = button("dot", `Picture ${i + 1} of ${slides.length}`, "");
    d.addEventListener("click", () => go(i));
    dots.appendChild(d);
    return d;
  });
  const sync = () => {
    const at = current();
    const slide = document.activeElement?.closest(".slide");
    if (slide && strip.contains(slide) && slide !== slides[at]) {
      strip.focus({ preventScroll: true });
    }
    dot.forEach((d, i) => {
      slides[i].toggleAttribute("data-current", i === at);
      // a slide out of view keeps its links out of the tab order and the reading order
      const hidden = i !== at;
      if (slides[i].inert !== hidden) slides[i].inert = hidden;
      if (i === at) d.setAttribute("aria-current", "true");
      else d.removeAttribute("aria-current");
    });
    prev.disabled = at === 0;
    next.disabled = at === last;
  };
  prev.addEventListener("click", () => go(current() - 1));
  next.addEventListener("click", () => go(current() + 1));
  strip.addEventListener("scroll", sync, { passive: true });
  strip.addEventListener("keydown", (e) => {
    const step = arrowStep(e.key);
    if (!step) return;
    e.preventDefault();
    go(current() + step);
  });
  const controls = document.createElement("div");
  controls.className = "picture-controls";
  for (const control of [prev, dots, next]) controls.appendChild(control);
  strip.parentElement?.appendChild(controls);
  sync();
  // a resize or rotation can move the snap point without a scroll event
  new ResizeObserver(sync).observe(strip);
  strip.setAttribute("data-browsing", "");
}

const viewer = document.querySelector<HTMLDialogElement>(".picture-viewer");
const image = viewer?.querySelector("img");
const caption = viewer?.querySelector("figcaption");
const stage = viewer?.querySelector<HTMLElement>(".viewer-stage");
const count = viewer?.querySelector(".viewer-count");
const error = viewer?.querySelector<HTMLElement>(".viewer-error");
const zoom = viewer?.querySelector<HTMLButtonElement>("[data-viewer-zoom]");
const close = viewer?.querySelector<HTMLButtonElement>("[data-viewer-close]");
const prev = viewer?.querySelector<HTMLButtonElement>("[data-viewer-prev]");
const next = viewer?.querySelector<HTMLButtonElement>("[data-viewer-next]");
if (viewer && image && caption && stage && count && error && zoom && close && prev && next) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let at = 0;
  let opener: HTMLAnchorElement;
  let previewUrl = "";
  // The picture's box is k times the stage, so k = 1 shows the whole picture.
  // "framed" crops plain backdrop around a small subject; "zoomed" is the reader's own zoom.
  let k = 1;
  let mode: "" | "framed" | "zoomed" = "";
  let framing: { box: Box; ratio: number } | null = null;
  const labels = { "": "Zoom in", framed: "Whole picture", zoomed: "Fit picture" };
  // a live region: writing the same text again would announce it again
  const counted = () => {
    const text = countLabel(at, slides.length, mode === "framed");
    if (count.textContent !== text) count.textContent = text;
  };
  const set = (next: typeof mode, scale: number, left = 0, top = 0) => {
    mode = next;
    k = scale;
    stage.classList.toggle("framed", mode === "framed");
    stage.classList.toggle("zoomed", mode === "zoomed");
    stage.style.setProperty("--k", String(k));
    stage.scrollTo(left, top);
    zoom.textContent = labels[mode];
    zoom.toggleAttribute("data-zoomed", mode !== "");
    counted();
  };
  const fitPicture = () => set("", 1);
  const zoomAt = (scale: number, x = stage.clientWidth / 2, y = stage.clientHeight / 2) => {
    const to = zoomView(scale, k, stage.scrollLeft, stage.scrollTop, x, y);
    set("zoomed", to.scale, to.left, to.top);
  };
  const frame = () => {
    if (!framing || mode === "zoomed") return;
    const [W, H] = [stage.clientWidth, stage.clientHeight];
    if (!W || !H) return;
    const to = frameView(framing.box, framing.ratio, W, H);
    if (!to) return mode === "framed" ? fitPicture() : undefined;
    set("framed", to.scale, to.left, to.top);
  };
  // a 64px copy is enough to find the backdrop; a host without CORS fails the load, so no crop
  let view = 0;
  const findSubject = (src: string, token: number) => {
    let url: URL;
    try {
      url = new URL(src);
    } catch {
      return;
    }
    const probe = new Image();
    probe.crossOrigin = "anonymous";
    probe.addEventListener("load", () => {
      // hidden: the preview failed, so there is nothing on screen to frame
      if (token !== view || !viewer.open || mode !== "" || image.hidden) return;
      const scale = 64 / Math.max(probe.naturalWidth, probe.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(probe.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(probe.naturalHeight * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      try {
        context?.drawImage(probe, 0, 0, canvas.width, canvas.height);
        const pixels = context?.getImageData(0, 0, canvas.width, canvas.height);
        const box = pixels && backdropBox(pixels.data, canvas.width, canvas.height);
        if (!box) return;
        framing = { box, ratio: probe.naturalWidth / probe.naturalHeight };
        frame();
      } catch {
        // tainted canvas: the whole picture stays in view
      }
    });
    // the strip loaded this preview without CORS, and that cached copy fails a CORS request
    url.searchParams.set("viewer", "1");
    probe.src = url.href;
  };
  new ResizeObserver(() => {
    if (mode === "framed") frame();
  }).observe(stage);
  const show = (index: number) => {
    if (index < 0 || index >= slides.length) return;
    const moved = index !== at;
    const token = ++view;
    at = index;
    const source = slides[at].querySelector("img");
    const link = slides[at].querySelector<HTMLAnchorElement>(".picture-open");
    const credit = slides[at].querySelector("figcaption");
    if (!source || !credit) return;
    framing = null;
    fitPicture();
    error.hidden = true;
    image.hidden = false;
    zoom.disabled = false;
    image.alt = source.alt;
    // the original replaces the preview once loaded
    previewUrl = previewSrc(link?.href, source.src, source.currentSrc);
    image.src = previewUrl;
    const original = link?.href ?? previewUrl;
    if (original !== previewUrl) {
      const full = new Image();
      full.addEventListener("load", () => {
        if (token !== view) return;
        // the original can arrive after the preview failed
        image.src = original;
        image.hidden = false;
        error.hidden = true;
        zoom.disabled = false;
      });
      full.src = original;
    }
    findSubject(previewUrl, token);
    // the neighbours' previews are lazy in the strip; ask for them now
    for (const i of [at - 1, at + 1]) {
      const neighbour = slides[i]?.querySelector("img");
      if (neighbour) neighbour.loading = "eager";
    }
    if (moved && !reduce.matches) {
      image.animate({ opacity: [0, 1] }, { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }
    const captionHadFocus = caption.contains(document.activeElement);
    const line = credit.querySelector(".picture-credit")?.cloneNode(true);
    const context = credit.querySelector("template")?.content.cloneNode(true);
    caption.replaceChildren(...[line, context].filter((node) => node != null));
    counted();
    if (
      captionHadFocus ||
      (document.activeElement === prev && at === 0) ||
      (document.activeElement === next && at === slides.length - 1)
    ) {
      stage.focus({ preventScroll: true });
    }
    prev.disabled = at === 0;
    next.disabled = at === slides.length - 1;
  };
  slides.forEach((slide, i) => {
    const link = slide.querySelector<HTMLAnchorElement>(".picture-open");
    link?.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      // the viewer grows out of the picture that was opened
      const from = link.getBoundingClientRect();
      viewer.style.setProperty("--from-x", `${from.left + from.width / 2}px`);
      viewer.style.setProperty("--from-y", `${from.top + from.height / 2}px`);
      at = i;
      show(i);
      viewer.showModal();
      close.focus();
    });
  });
  close.addEventListener("click", () => viewer.close());
  viewer.addEventListener("close", () => opener?.focus({ preventScroll: true }));
  prev.addEventListener("click", () => show(at - 1));
  next.addEventListener("click", () => show(at + 1));
  zoom.addEventListener("click", () => {
    if (mode !== "") return fitPicture();
    zoomAt(2);
    stage.focus({ preventScroll: true });
  });
  // a click on the picture zooms in at that point, and out again; a drag pans instead
  let drag: { x: number; y: number; moved: boolean } | null = null;
  let dragged = false;
  stage.addEventListener("pointerdown", (event) => {
    dragged = false;
    if (event.pointerType === "mouse" && event.button === 0 && mode === "zoomed") {
      drag = { x: event.clientX, y: event.clientY, moved: false };
      stage.setPointerCapture(event.pointerId);
    }
  });
  stage.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    stage.scrollBy(-dx, -dy);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  // pointerup and then lostpointercapture both end a drag: only the first may set `dragged`
  const endDrag = () => {
    if (!drag) return;
    dragged = drag.moved;
    drag = null;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  // closing the viewer mid-drag releases the capture, and no pointerup follows
  stage.addEventListener("lostpointercapture", endDrag);
  stage.addEventListener("click", (event) => {
    if (dragged || image.hidden) return;
    if (mode === "zoomed") return fitPicture();
    const box = stage.getBoundingClientRect();
    zoomAt(clickZoom(k), event.clientX - box.left, event.clientY - box.top);
  });
  viewer.addEventListener("keydown", (event) => {
    const step = arrowStep(event.key);
    if (mode === "zoomed" || !step) return;
    event.preventDefault();
    show(at + step);
  });
  let touch: { x: number; y: number; id: number } | null = null;
  stage.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" && !touch && mode !== "zoomed") {
      touch = { x: event.clientX, y: event.clientY, id: event.pointerId };
    }
  });
  const cancelTouch = () => {
    touch = null;
  };
  stage.addEventListener("pointercancel", cancelTouch);
  stage.addEventListener("lostpointercapture", cancelTouch);
  window.addEventListener("blur", cancelTouch);
  viewer.addEventListener("close", cancelTouch);
  window.addEventListener("pointerup", (event) => {
    if (!touch || touch.id !== event.pointerId) return;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    touch = null;
    const action = swipe(dx, dy);
    if (action === "close") viewer.close();
    else if (action) show(at + action);
  });
  image.addEventListener("error", () => {
    if (image.src !== previewUrl) {
      image.src = previewUrl;
      return;
    }
    fitPicture();
    image.hidden = true;
    error.hidden = false;
    if (document.activeElement === zoom) stage.focus({ preventScroll: true });
    zoom.disabled = true;
  });
}
