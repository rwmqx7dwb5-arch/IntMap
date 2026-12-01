/* Shared by timetable search and the final check before publishing a transit itinerary. */

const DAY_MS = 86400000;
const formatters = new Map();
const dateTime = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?)?$/;

export function zoneParts(ms, tz) {
  let formatter = formatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone:tz, hourCycle:'h23', year:'numeric', month:'2-digit',
      day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' });
    formatters.set(tz, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date:parts.year + '-' + parts.month + '-' + parts.day,
    secs:Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second) };
}

function utcDate(date) {
  return Date.parse(date + 'T00:00:00Z');
}

function wallUtc(ms, tz) {
  const parts = zoneParts(ms, tz);
  return utcDate(parts.date) + parts.secs * 1000;
}

/** Resolve a civil time. A repeated wall time uses its first occurrence, and a skipped time has no instant. */
export function zonedMs(date, secs, tz) {
  if (!Number.isFinite(secs)) return NaN;
  const day = utcDate(date);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return NaN;
  const target = day + secs * 1000;
  const whole = Math.floor(target / 1000) * 1000, remainder = target - whole;
  const offsets = new Set([-DAY_MS, 0, DAY_MS].map((shift) => wallUtc(whole + shift, tz) - whole - shift));
  const valid = [...offsets].map((offset) => whole - offset).filter((ms) => wallUtc(ms, tz) === whole);
  return valid.length ? Math.min(...valid) + remainder : NaN;
}

export function transitRequestMs(time, tz) {
  if (typeof time !== 'string') return new Date(time).getTime();
  const local = dateTime.exec(time);
  if (!local) return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(time) ? Date.parse(time) : NaN;
  const [, date, h = '00', m = '00', s = '00', fraction = ''] = local;
  return +h > 23 || +m > 59 || +s > 59 ? NaN : zonedMs(date, +h * 3600 + +m * 60 + +s + Number(fraction), tz);
}

export function agencyNameKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

// Native GTFS rides carry their family. These aliases cover existing provider modes.
const providerFamilies = {
  HIGHSPEED_RAIL:'RAIL', LONG_DISTANCE_TRAIN:'RAIL', NIGHT_RAIL:'RAIL', REGIONAL_FAST_RAIL:'RAIL',
  REGIONAL_RAIL:'RAIL', INTERREGIONAL_RAIL:'RAIL', SUBURBAN:'RAIL', COACH:'BUS', METRO:'SUBWAY', LIGHT_RAIL:'TRAM',
};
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
  const family = modeKey(service?.modeFamily) || providerFamilies[mode];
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
