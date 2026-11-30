/* Shared by timetable search and the final check before publishing a transit itinerary. */
import { transitModeFamily } from './transit-gtfs-shapes.js';

export function agencyNameKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

const modeAliases = new Map([
  ['HIGH_SPEED_RAIL', 'HIGHSPEED_RAIL'], ['LONG_DISTANCE', 'LONG_DISTANCE_TRAIN'],
  ['SLEEPER_RAIL', 'NIGHT_RAIL'], ['NIGHT_TRAIN', 'NIGHT_RAIL'], ['SUBURBAN_RAIL', 'SUBURBAN'],
  ['INTER_REGIONAL_RAIL', 'INTERREGIONAL_RAIL'], ['TRAMWAY', 'TRAM'],
]);
function modeKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  return modeAliases.get(key) || key;
}

export function modeAllowed(service, allowed) {
  if (!Array.isArray(allowed)) return true;
  const mode = modeKey(service?.mode ?? service);
  const family = modeKey(service?.modeFamily) || transitModeFamily(mode);
  const code = service?.routeType;
  return allowed.some((value) => {
    const key = modeKey(value);
    return key && (key === mode || key === family || (Number.isSafeInteger(code) && key === String(code)) ||
      (key === 'COACH' && family === 'BUS' && mode.endsWith('_COACH')));
  });
}

export function satisfiesTransit(itinerary, opts) {
  const legs = itinerary.legs || [];
  const ride = (l) => l.mode !== 'WALK' && l.mode !== 'FOOT';
  if (opts.arriveBy) {
    const deadline = new Date(opts.time).getTime();
    const final = itinerary.endTime || legs.at(-1)?.endTime;
    const ends = [final, ...legs.map((l) => l.endTime || l.scheduledEndTime)].filter(Boolean);
    if (!Number.isFinite(deadline) || !final || !ends.every((end) => Date.parse(end) <= deadline)) return false;
  }
  if (opts.agencyName && (!legs.some(ride) || !legs.filter(ride).every((leg) =>
    agencyNameKey(leg.agencyName) === agencyNameKey(opts.agencyName)))) return false;
  if (opts.transitModes && (!legs.some(ride) || !legs.filter(ride).every((l) => modeAllowed(l, opts.transitModes)))) return false;
  if (opts.maxWalkM != null) {
    const firstRide = legs.findIndex(ride);
    const access = legs.slice(0, firstRide < 0 ? legs.length : firstRide);
    const egress = legs.slice(legs.findLastIndex(ride) + 1);
    const distance = (ls) => ls.reduce((m,l) => m + (Number.isFinite(l.distance) ? l.distance : Infinity), 0);
    if (Math.max(distance(access), distance(egress)) > opts.maxWalkM) return false;
  }
  return true;
}

export function constraintMessage(c, L) {
  if (!c) return '';
  const conditions = [];
  if (c.arriveBy) conditions.push(L('arrival by ', '到着期限 ')+c.arriveBy);
  if (c.agencyName) conditions.push(L('operator ', '運行会社 ')+c.agencyName);
  if (c.transitModes) conditions.push(L('allowed transit modes ', '利用可能な交通手段 ')+c.transitModes.join(', '));
  if (c.maxWalkM != null) conditions.push(L('access walk up to ', '乗降時の徒歩上限 ')+c.maxWalkM+' m');
  return conditions.length ? L('No itinerary could be confirmed for ', '次の条件を満たす旅程は確認できませんでした。')+conditions.join(' / ') : '';
}
