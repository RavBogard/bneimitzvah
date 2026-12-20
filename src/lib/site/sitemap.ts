import { NAMED_READINGS } from "../readings/named-readings";
import { INDEXABLE_PATHS } from "./indexing";
import { STUDY_ORIGIN } from "../navigation/canonical";

/**
 * Public URLs worth indexing, as absolute URLs on the canonical origin: the public routes (and on CRC Torah `/`, this week's reading page, which plain
 * /read names as its canonical address, so /read itself is left out there) and one reading per weekly parashah (the stable `/read?reading=<slug>`
 * shape). Nothing signed-in, no saved or dated address, no ids.
 */
export function sitemapPaths(origin: string | null = null): string[] {
  const torah = origin === STUDY_ORIGIN;
  return [...torah ? ["/"] : [], ...INDEXABLE_PATHS.filter(path => !torah || path !== "/read"), ...torah ? ["/recordings"] : [],
    ...NAMED_READINGS.filter(reading => reading.group === "parashah").map(reading => `/read?reading=${encodeURIComponent(reading.slug)}`)];
}
export function sitemapEntries(origin: string | null): { url: string }[] {
  return origin ? sitemapPaths(origin).map(path => ({ url: `${origin}${path}` })) : [];
}
