import { site } from "../config";
import type { Credit, Warning } from "../types";
import { getJson, safe } from "../util";

// NOTE: US only. MeteoAlarm's terms (section 5) require redistributed warnings to be on average
// under five and never over ten minutes behind meteoalarm.org, a fixed disclaimer, and a credit per
// national service; its point-to-region outlines are not under the open licence either. A cached
// line on this page meets none of that, so Europe has no warnings source yet.
const { latitude: lat, longitude: lon } = site.location;
/** The NWS matches the point to its forecast zone and county, so only this place's alerts come back. */
export const NWS_URL = `https://api.weather.gov/alerts/active?point=${lat},${lon}&status=actual`;
const NWS: Credit = {
  name: "National Weather Service",
  url: `https://forecast.weather.gov/MapClick.php?lat=${lat}&lon=${lon}`,
};

// Minor and Unknown are statements and tests, not warnings to act on.
const SEVERITY = ["Extreme", "Severe", "Moderate"] as const;

interface Props {
  event?: unknown;
  severity?: unknown;
  messageType?: unknown;
  onset?: unknown;
  ends?: unknown;
  expires?: unknown;
}

const instant = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);

/** The point's active alerts worth a line, most severe first; [] when there are none. */
export function parseNwsAlerts(raw: unknown): Warning[] {
  const features = (raw as { features?: unknown })?.features;
  if (!Array.isArray(features)) throw new Error("NWS alerts are not a feature list");
  return features
    .flatMap((f): Warning[] => {
      const p = ((f as { properties?: Props })?.properties ?? {}) as Props;
      const severity = SEVERITY.find((s) => s === p.severity);
      if (!severity || typeof p.event !== "string" || !p.event.trim() || p.messageType === "Cancel") return [];
      return [
        {
          severity,
          event: p.event.trim(),
          from: instant(p.onset),
          until: instant(p.ends) ?? instant(p.expires),
          credit: NWS,
        },
      ];
    })
    .sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
}

export const fetchWarnings = () =>
  safe("nws alerts", async () => parseNwsAlerts(await getJson(NWS_URL, "application/geo+json")));

/** The cached warnings that have not ended by `now`; a cached list can outlive an alert. */
export const activeWarnings = (warnings: Warning[] | null, now: Date): Warning[] =>
  (warnings ?? []).filter((w) => !w.until || Date.parse(w.until) > now.getTime());
