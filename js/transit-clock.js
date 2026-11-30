/* GTFS Schedule elapsed time and stop-time parsing. */
import { zonedMs } from './transit-constraints.js';
export { transitRequestMs, zonedMs, zoneParts } from './transit-constraints.js';

/** GTFS Schedule measures elapsed time starting twelve real hours before local noon. */
export function gtfsServiceStart(date, tz) {
  return zonedMs(date, 12 * 3600, tz) - 12 * 3600000;
}

/** GTFS stop-time value in elapsed seconds, including values after 24:00. */
export function gtfsTimeSeconds(value) {
  const match = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(String(value ?? '').trim());
  if (!match) return NaN;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
  return Number.isSafeInteger(seconds) ? seconds : NaN;
}
