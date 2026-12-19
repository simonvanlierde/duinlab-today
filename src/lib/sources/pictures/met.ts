import type { Picture } from "../../types";
import { getJson, HttpError, httpsUrl, safe, stripTags } from "../../util";
import { artwork, dayPick, firstPicture } from "./kit";

interface MetObject {
  objectID: number;
  isPublicDomain?: boolean;
  primaryImageSmall?: string;
  primaryImage?: string;
  title?: string;
  artistDisplayName?: string;
  objectDate?: string;
  objectURL?: string;
  medium?: string;
  dimensions?: string;
}

export function parseMet(o: MetObject): Picture | null {
  const imageUrl = httpsUrl(o.primaryImageSmall);
  const pageUrl = httpsUrl(o.objectURL);
  if (!o.isPublicDomain || !imageUrl || !o.title || !pageUrl) return null;
  return artwork({
    kind: "met",
    title: o.title,
    by: o.artistDisplayName?.trim() || null,
    date: o.objectDate?.trim() || null,
    imageUrl,
    fullImageUrl: httpsUrl(o.primaryImage),
    pageUrl,
    explanation:
      [o.medium, o.dimensions]
        .map((s) => stripTags(s ?? ""))
        .filter(Boolean)
        .join(" · ") || undefined,
    credit: {
      name: "The Metropolitan Museum of Art (public domain)",
      url: "https://www.metmuseum.org/art/collection",
    },
  });
}

const MET = "https://collectionapi.metmuseum.org/public/collection/v1";
const MET_SEARCH = `${MET}.1/search?isHighlight=true&hasImages=true&q=*`;
const MET_TRIES = 6;

export const fetchMet = (date: string) =>
  safe("met", async () => {
    const began = Date.now();
    const { total } = await getJson<{ total: number }>(`${MET_SEARCH}&limit=1`);
    if (!total) return null;
    return dayPick("met", date, total, began, async (offset, _, failed) => {
      const { objectIDs } = await getJson<{ objectIDs: number[] | null }>(
        `${MET_SEARCH}&offset=${offset}&limit=${MET_TRIES}`,
      );
      // one at a time: the first object is usually the picture, and each fetch is a subrequest
      let answered = false;
      for (const id of objectIDs ?? []) {
        const object = await safe("met-object", () =>
          // a 404 is an object the search still lists but the collection withdrew: answered, unusable
          getJson<MetObject>(`${MET}/objects/${id}`).catch((error) => {
            if (error instanceof HttpError && error.status === 404) return {} as MetObject;
            throw error;
          }),
        );
        if (object == null) failed();
        answered ||= object != null;
        const picture = firstPicture([object], parseMet);
        if (picture) return picture;
      }
      // every object failing is an outage (the Met answers 403 to bursts), not an empty window
      if (objectIDs?.length && !answered) throw new Error("met: no object answered");
      return null;
    });
  });
