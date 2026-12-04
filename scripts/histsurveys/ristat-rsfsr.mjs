import { SOURCE as RISTAT, fetchRaw, harvest as readRistat } from './ristat.mjs';

export { fetchRaw };
export const SOURCE = { ...RISTAT, key: 'ristat-rsfsr', title: 'Russian Empire Historical GIS Maps (1897) — geometry checked against RSFSR records' };

const continuity = {
  // Kursk Governorate, cadastral predecessor RISTAT Gub_ID 51. The archival
  // 1924 description lists the same 15 uezds, including Putivl; the 1924
  // reform changes their grouping internally. The 1925 decree transfers land.
  'ristat:1897:51': {
    start: '1919-12-01',
    end: '1925-10-16',
    startBasis: 'RISTAT outline checked against the 1924 provincial district roster; the Kursk state archive records the restoration of provincial administration in late 1919.',
    endBasis: 'The 16 October 1925 Presidium decree transferred territory including most of the former Putivl uezd to the Ukrainian SSR.',
  },
};

export async function harvest() {
  const { units: original } = await readRistat();
  const byId = new Map(original.map(unit => [unit.id, unit]));
  const units = Object.entries(continuity).map(([id, dates]) => {
    const unit = byId.get(id);
    if (!unit) throw new Error('RISTAT continuity: missing ' + id);
    return {
      ...unit, ...dates, id: 'ristat-rsfsr:' + unit.gubId,
      sovereign: 'RUS', peerLevel: 4,
      startPrecision: 'month', startDerived: true, endPrecision: 'day', endDerived: true,
    };
  });
  return { source: SOURCE, units, dropped: [] };
}
