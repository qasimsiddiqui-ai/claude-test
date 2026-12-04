// Places on Paper's maps, by name: every country of the world map and every
// US state, with a point to pin its label on. Checks resolve the names a
// script uses here; the renderer has the shapes. Pure data.

import { COUNTRY_ROWS, STATE_ROWS } from "./geo-data";

export type Place = { id: string; name: string; /** lon (countries) or Albers x (states) */ x: number; /** lat (countries) or Albers y (states) */ y: number; bbox: number[] };

export const COUNTRIES: Place[] = COUNTRY_ROWS.map(([id, name, x, y, bbox]) => ({ id, name, x, y, bbox }));
export const STATES: Place[] = STATE_ROWS.map(([id, name, x, y, bbox]) => ({ id, name, x, y, bbox }));

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Other names people use for the map's countries. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "United States of America",
  us: "United States of America",
  "united states": "United States of America",
  america: "United States of America",
  uk: "United Kingdom",
  britain: "United Kingdom",
  "great britain": "United Kingdom",
  "czech republic": "Czechia",
  "czech rep": "Czechia",
  "dr congo": "Dem. Rep. Congo",
  drc: "Dem. Rep. Congo",
  "democratic republic of the congo": "Dem. Rep. Congo",
  "republic of the congo": "Congo",
  "ivory coast": "Côte d'Ivoire",
  "south sudan": "S. Sudan",
  "north macedonia": "Macedonia",
  "bosnia and herzegovina": "Bosnia and Herz.",
  bosnia: "Bosnia and Herz.",
  "dominican republic": "Dominican Rep.",
  "central african republic": "Central African Rep.",
  "equatorial guinea": "Eq. Guinea",
  swaziland: "eSwatini",
  eswatini: "eSwatini",
  "east timor": "Timor-Leste",
  burma: "Myanmar",
  uae: "United Arab Emirates",
  "south korea": "South Korea",
  korea: "South Korea",
  "western sahara": "W. Sahara",
  "falkland islands": "Falkland Is.",
  "solomon islands": "Solomon Is.",
  turkiye: "Turkey",
  "türkiye": "Turkey",
  holland: "Netherlands",
  "the netherlands": "Netherlands",
};

/** US postal codes of the states (and DC). */
export const STATE_CODES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
  MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const byNorm = (list: Place[]) => new Map(list.map((p) => [norm(p.name), p]));
const COUNTRY_BY_NAME = byNorm(COUNTRIES);
const STATE_BY_NAME = byNorm(STATES);

/** A country by name, common alias or ISO 3166-1 numeric id ("156", "China", "USA"). */
export function findCountry(query: string): Place | null {
  const q = query.trim();
  if (/^\d{1,3}$/.test(q)) return COUNTRIES.find((c) => c.id === q.padStart(3, "0")) ?? null;
  const k = norm(q);
  const alias = COUNTRY_ALIASES[k];
  return COUNTRY_BY_NAME.get(alias ? norm(alias) : k) ?? null;
}

/** A US state by name, postal code or FIPS id ("North Dakota", "ND", "38"). */
export function findState(query: string): Place | null {
  const q = query.trim();
  if (/^\d{1,2}$/.test(q)) return STATES.find((s) => s.id === q.padStart(2, "0")) ?? null;
  const code = STATE_CODES[q.toUpperCase()];
  if (code && q.length === 2) return STATE_BY_NAME.get(norm(code)) ?? null;
  return STATE_BY_NAME.get(norm(q)) ?? null;
}

/** Up to `n` names that start like the query, for error messages. */
export function closeNames(query: string, list: Place[], n = 5): string[] {
  const k = norm(query);
  const first = k.slice(0, 3);
  const hits = list.filter((p) => norm(p.name).startsWith(first) || norm(p.name).includes(k));
  return hits.slice(0, n).map((p) => p.name);
}
