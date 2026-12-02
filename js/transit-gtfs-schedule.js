import { gtfsTimeSeconds } from './transit-clock.js';

export function gtfsStopTimes(row) {
  const a = gtfsTimeSeconds(row.arrival_time), d = gtfsTimeSeconds(row.departure_time);
  return [Number.isFinite(a) ? a : d, Number.isFinite(d) ? d : a];
}

export function gtfsAccessCode(value) {
  const code = Number(value);
  return code === 1 || code === 2 || code === 3 ? code : 0;
}

// Preserve the prohibition bits of legacy bundles. Higher bits hold the
// arrangement code so old bundles still decode without a format guess.
export function encodeGtfsAccess(pickup, dropOff) {
  return (pickup === 1 ? 1 : pickup << 2) | (dropOff === 1 ? 2 : dropOff << 4);
}

export function gtfsPickup(flags) {
  return flags & 1 ? 1 : (flags >> 2) & 3;
}

export function gtfsDropOff(flags) {
  return flags & 2 ? 1 : (flags >> 4) & 3;
}

export function gtfsPassengerStatus(code) {
  return code === 1 ? 'prohibited' : code >= 2 ? 'arrangement-required' : 'regular';
}

export function gtfsArrangement(code) {
  return code === 2 ? 'phone-agency' : code === 3 ? 'coordinate-with-driver' : null;
}

export function gtfsFrequencyWindow(row) {
  const startSeconds = gtfsTimeSeconds(row.start_time), endSeconds = gtfsTimeSeconds(row.end_time);
  const headwaySeconds = Number(row.headway_secs), exactTimes = String(row.exact_times ?? '').trim();
  if (!Number.isSafeInteger(startSeconds) || !Number.isSafeInteger(endSeconds) || startSeconds >= endSeconds ||
      !Number.isSafeInteger(headwaySeconds) || headwaySeconds <= 0 || !['','0','1'].includes(exactTimes)) return null;
  return { startSeconds, endSeconds, headwaySeconds, exact:exactTimes === '1' };
}
