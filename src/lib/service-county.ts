/**
 * Which counties a business serves, and whether an address is in one of them.
 *
 * A service area used to be only a radius around the business address, and a
 * radius cannot say "Orange County only": one wide enough to reach San
 * Clemente also reaches Long Beach and Corona. When a business lists counties
 * (`service_settings.service_counties`), calls, texts and the website book only
 * addresses the map places in one of them, and offer anyone else a callback. A
 * business that lists none keeps its radius.
 *
 * Import-free, so the rule can be tested without a request.
 */

/** A county as compared: "Orange County", "orange" and " ORANGE  COUNTY " are one county. */
export function countyKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bcounty\b/g, "")
    .replace(/[^a-z]/g, "");
}

/** The counties a business listed, tidied. Empty means its radius decides. */
export function readServiceCounties(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const counties: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const name = entry.trim().replace(/\s+/g, " ");
    const key = countyKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    counties.push(name);
  }
  return counties;
}

export type CountyCheck =
  | { kind: "inside"; county: string }
  | { kind: "outside"; county: string }
  /** The map named no county, which on its own never turns a customer away. */
  | { kind: "unverified" };

/**
 * Whether the county the map put an address in is one the business serves.
 *
 * Asked only when the business has listed counties. A lookup that named no
 * county is "unverified": the address is not refused for what the map could
 * not say.
 */
export function checkServiceCounty(input: {
  counties: string[];
  foundCounty?: string | null;
}): CountyCheck {
  const found = (input.foundCounty ?? "").trim();
  if (!countyKey(found)) return { kind: "unverified" };
  const served = input.counties.some((county) => countyKey(county) === countyKey(found));
  return served ? { kind: "inside", county: found } : { kind: "outside", county: found };
}

/** "Orange County", whether it was saved as "Orange" or "Orange County". */
function countyName(value: string): string {
  return /\bcounty$/i.test(value.trim()) ? value.trim() : `${value.trim()} County`;
}

/**
 * The area as the receptionist says it: "Orange County, California", or
 * "Orange County and Los Angeles County, California".
 */
export function countyAreaLabel(counties: string[], stateName = ""): string {
  const names = counties.map(countyName);
  const list =
    names.length <= 1
      ? (names[0] ?? "")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return [list, stateName.trim()].filter(Boolean).join(", ");
}
