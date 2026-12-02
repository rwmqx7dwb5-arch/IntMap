/* WHICH DATES A SOURCE NAME MAY LABEL THE MAP.
 * A Pleiades name period says when the name was attested, not when this layer should speak. Two facts
 * from the source's own vocabulary (https://pleiades.stoa.org/vocabularies/time-periods, read 2026-12-02)
 * decide it, and neither is a list of places:
 *  - "Modern (AD 1700-Present)" is [[1700, 2100]]: 2100 is the vocabulary's stand-in for "now", and the
 *    century-end years 1999 / 2000 / 2099 are used the same way. Measured on the bundle (2026-12-02): name
 *    ends 1950 -> 15, 1999 -> 952, 2000 -> 513, 2099 -> 594, 2100 -> 1246, nothing between 1951 and 1998.
 *    A name ending at or after PRESENT_FROM is therefore a name that is STILL IN USE.
 *  - A name still in use is the present-day map's to write (the base map's own city and place labels, which
 *    Chronos draws unchanged for every date: what is the same as today is drawn as today). This layer
 *    must not stamp a second label over it, so such a name labels the map only before MODERN_START, in the
 *    era the Pleiades periods were written for. Names that began in the Modern period and run to now are
 *    not drawn at all: they are today's name for the site (a village, a "Roman villa" description).
 * A name that ENDED before the present (a town abandoned in 1923, a Hellenistic city) keeps its own period:
 * it is evidence the place existed and has nothing in the base map to duplicate.
 * Expires if: Pleiades redefines Modern, or stops using century-end years as "now" (the build test measures
 * the gap again). Canonical for both numbers: this file. */
const MODERN_START = 1700, PRESENT_FROM = 1999;
export function nameShownAt(n, year, toYear = raw => raw) {
  const start = toYear(n.s), end = toYear(n.e);
  if (!(start <= year && end >= year)) return false;
  return n.e < PRESENT_FROM || year < MODERN_START;
}
