import { expect, it } from "vitest";
import { imageSources, slideSizes } from "../../src/lib/image-sources";

const nasa = "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/december";

// URL shapes as each source stores them (test/unit/fixtures and the live feeds)
it.each([
  {
    host: "NASA, a portrait original",
    url: `${nasa}/STScI.jpg?w=3617&h=4000&fit=clip`,
    src: `${nasa}/STScI.jpg?w=960&h=960&fit=clip`,
    srcset: `${nasa}/STScI.jpg?w=640&h=640&fit=clip 579w, ${nasa}/STScI.jpg?w=960&h=960&fit=clip 868w, ${nasa}/STScI.jpg?w=1600&h=1600&fit=clip 1447w`,
  },
  {
    host: "NASA, an original smaller than the largest box",
    url: `${nasa}/small.jpg?w=1200&h=800&fit=clip`,
    src: `${nasa}/small.jpg?w=960&h=960&fit=clip`,
    srcset: `${nasa}/small.jpg?w=640&h=640&fit=clip 640w, ${nasa}/small.jpg?w=960&h=960&fit=clip 960w, ${nasa}/small.jpg?w=1200&h=800&fit=clip 1200w`,
  },
  {
    host: "NASA, without its size",
    url: `${nasa}/plain.jpg`,
    src: `${nasa}/plain.jpg?w=960&h=960&fit=clip`,
  },
  {
    host: "Rijksmuseum (Micrio IIIF)",
    url: "https://iiif.micr.io/mPymb/full/960,/0/default.jpg",
    src: "https://iiif.micr.io/mPymb/full/960,/0/default.jpg",
    srcset:
      "https://iiif.micr.io/mPymb/full/640,/0/default.jpg 640w, https://iiif.micr.io/mPymb/full/960,/0/default.jpg 960w",
  },
  {
    host: "Art Institute of Chicago (IIIF, unverified sizes)",
    url: "https://www.artic.edu/iiif/2/6644829f/full/843,/0/default.jpg",
    src: "https://www.artic.edu/iiif/2/6644829f/full/843,/0/default.jpg",
  },
  {
    host: "Wellcome Collection (IIIF)",
    url: "https://iiif.wellcomecollection.org/image/V0042657/full/960,/0/default.jpg",
    src: "https://iiif.wellcomecollection.org/image/V0042657/full/960,/0/default.jpg",
    srcset:
      "https://iiif.wellcomecollection.org/image/V0042657/full/640,/0/default.jpg 640w, https://iiif.wellcomecollection.org/image/V0042657/full/960,/0/default.jpg 960w",
  },
  {
    host: "SMK (IIIF best fit, unverified sizes)",
    url: "https://iip-thumb.smk.dk/iiif/jp2/KMS969.jp2/full/!1024,/0/default.jpg",
    src: "https://iip-thumb.smk.dk/iiif/jp2/KMS969.jp2/full/!1024,/0/default.jpg",
  },
  {
    host: "SMK (its own thumbnail)",
    url: "https://api.smk.dk/api/v1/thumbnail/48983902-6471-47b4-9857-b4260e05141f.jpg",
    src: "https://api.smk.dk/api/v1/thumbnail/48983902-6471-47b4-9857-b4260e05141f.jpg",
  },
  {
    host: "Wikimedia",
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Verdun_%E2%80%93_Crypte.jpg/960px-Verdun_%E2%80%93_Crypte.jpg?utm_content=thumbnail",
    src: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Verdun_%E2%80%93_Crypte.jpg/960px-Verdun_%E2%80%93_Crypte.jpg?utm_content=thumbnail",
    srcset:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Verdun_%E2%80%93_Crypte.jpg/500px-Verdun_%E2%80%93_Crypte.jpg?utm_content=thumbnail 500w, https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Verdun_%E2%80%93_Crypte.jpg/960px-Verdun_%E2%80%93_Crypte.jpg?utm_content=thumbnail 960w",
  },
  {
    host: "Wikimedia, a thumbnail already small",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/56/A.jpg/330px-A.jpg",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/56/A.jpg/330px-A.jpg",
  },
  {
    host: "Wikimedia, an original whose name starts like a thumbnail",
    url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/960px-Foo.jpg",
    src: "https://upload.wikimedia.org/wikipedia/commons/a/ab/960px-Foo.jpg",
  },
  {
    host: "Wikimedia, an SVG's thumbnail",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.svg/960px-Foo.svg.png",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.svg/960px-Foo.svg.png",
    srcset:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.svg/500px-Foo.svg.png 500w, https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.svg/960px-Foo.svg.png 960w",
  },
  {
    host: "Wikimedia, a TIFF page's thumbnail",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.tif/page1-960px-Foo.tif.jpg",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.tif/page1-960px-Foo.tif.jpg",
    srcset:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.tif/page1-500px-Foo.tif.jpg 500w, https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.tif/page1-960px-Foo.tif.jpg 960w",
  },
  {
    host: "Wikimedia, a PDF page's thumbnail",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.pdf/lossy-page1-960px-Foo.pdf.jpg",
    src: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.pdf/lossy-page1-960px-Foo.pdf.jpg",
    srcset:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.pdf/lossy-page1-500px-Foo.pdf.jpg 500w, https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.pdf/lossy-page1-960px-Foo.pdf.jpg 960w",
  },
  {
    host: "The Met (no resizing)",
    url: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-19279-001.jpg",
    src: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-19279-001.jpg",
  },
  {
    host: "Cleveland (no resizing)",
    url: "https://openaccess-cdn.clevelandart.org/1991.55/1991.55_web.jpg",
    src: "https://openaccess-cdn.clevelandart.org/1991.55/1991.55_web.jpg",
  },
])("$host", ({ url, src, srcset }) => {
  const got = imageSources(url);
  expect({ src: got.src, srcset: got.srcset }).toEqual({ src, srcset });
  expect(got.sizes === undefined).toBe(srcset === undefined);
});

it.each([
  [undefined, undefined, "(min-width: 1100px) calc(min(45vw, 600px)), calc((100vw - 32px))"],
  [1600, 900, "(min-width: 1100px) calc(min(45vw, 600px)), calc((100vw - 32px))"],
  // a portrait picture shows at the 6:5 box's height: 3617 / 4000 * 5 / 6 = 0.75 of its width
  [3617, 4000, "(min-width: 1100px) calc(min(45vw, 600px) * 0.75), calc((100vw - 32px) * 0.75)"],
  // a scroll 100 times taller than wide still asks for a tenth of the width
  [100, 10000, "(min-width: 1100px) calc(min(45vw, 600px) * 0.10), calc((100vw - 32px) * 0.10)"],
])("sizes a %s x %s picture to the width it shows at", (w, h, sizes) => {
  expect(slideSizes(w, h)).toBe(sizes);
});

it("sizes a NASA picture by the size its URL names", () => {
  expect(imageSources(`${nasa}/STScI.jpg?w=3617&h=4000&fit=clip`).sizes).toBe(slideSizes(3617, 4000));
});

// the feed's `apod:hdurl` since December 2026: the original, which ignores `w`
it("serves NASA's /content/dam/ original through the resizer at the stored size", () => {
  const dam = "https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/december/Nogales_Geminidas.jpeg";
  const sized = dam.replace("/content/dam/", "/dynamicimage/assets/");
  expect(imageSources(dam, 4397, 4397)).toEqual({
    src: `${sized}?w=960&h=960&fit=clip`,
    srcset: `${sized}?w=640&h=640&fit=clip 640w, ${sized}?w=960&h=960&fit=clip 960w, ${sized}?w=1600&h=1600&fit=clip 1600w`,
    sizes: slideSizes(4397, 4397),
  });
  expect(imageSources(dam)).toEqual({ src: `${sized}?w=960&h=960&fit=clip` });
});

it("takes a NASA picture's size from the stored day when the URL lacks it", () => {
  expect(imageSources(`${nasa}/plain.jpg`, 2000, 1000).src).toBe(`${nasa}/plain.jpg?w=960&h=960&fit=clip`);
});
