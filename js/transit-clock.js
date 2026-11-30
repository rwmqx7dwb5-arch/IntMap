/* GTFS elapsed service seconds and civil wall-clock input use different clocks. */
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

/** GTFS Schedule measures elapsed time starting twelve real hours before local noon. */
export function gtfsServiceStart(date, tz) {
  return zonedMs(date, 12 * 3600, tz) - DAY_MS / 2;
}

export function transitRequestMs(time, tz) {
  if (typeof time !== 'string') return new Date(time).getTime();
  const local = dateTime.exec(time);
  if (!local) return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(time) ? Date.parse(time) : NaN;
  const [, date, h = '00', m = '00', s = '00', fraction = ''] = local;
  return +h > 23 || +m > 59 || +s > 59 ? NaN : zonedMs(date, +h * 3600 + +m * 60 + +s + Number(fraction), tz);
}

/** GTFS stop-time value in elapsed seconds, including values after 24:00. */
export function gtfsTimeSeconds(value) {
  const match = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(String(value ?? '').trim());
  if (!match) return NaN;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
  return Number.isSafeInteger(seconds) ? seconds : NaN;
}
