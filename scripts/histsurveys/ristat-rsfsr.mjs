import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { SOURCE as RISTAT, fetchRaw as fetchRistat, harvest as readRistat } from './ristat.mjs';

export async function fetchRaw() {
  const file = await fetchRistat();
  const hash = createHash('sha1').update(fs.readFileSync(file)).digest('hex');
  if (hash !== 'cb2ebb7e346500e670bcf39c079fd2258dcebe3d')
    throw new Error('RISTAT continuity: the provinces file does not match the reviewed version 4.0');
  return file;
}
export const SOURCE = { ...RISTAT, key: 'ristat-rsfsr', title: 'Russian Empire Historical GIS Maps (1897) — geometry checked against imperial and RSFSR records' };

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
  // Uralsk, Lbishchensk, Guryev and Temir occupy the same outer footprint
  // on the 1914 Atlas of Asiatic Russia, sheet 34. The roster is attested
  // by the Uralsk Statistical Committee's calendar for 1914.
  'ristat:1897:81': {
    start: '1898-01-01',
    startPrecision: 'year',
    end: '1917-11-07',
    startBasis: 'Continuity after the 1897 census: the 1912 survey, the 1914 Atlas of Asiatic Russia (sheet 34), and the 1914 Uralsk district calendar place the same four districts inside the province.',
    endBasis: 'End of the reviewed imperial series at the November Revolution. The province did not cease to exist on this date.',
  },
  // The five districts are listed in the provincial yearbooks. The Brockhaus
  // and Efron province plate and the government 1914 atlas distinguish the
  // civil boundary from the Outer Ural oblasts and the Cossack land pattern.
  'ristat:1897:83': {
    start: '1898-01-01',
    startPrecision: 'year',
    end: '1917-11-07',
    startBasis: 'The 1897 census survey, the provincial address book for 1912, and sheet 34 of the 1914 Atlas of Asiatic Russia corroborate the extent of the five-district civil governorate.',
    endBasis: 'End of the reviewed imperial series at the November Revolution. The date does not imply that the civil governorate ended then.',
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
      startPrecision: dates.startPrecision || 'month', startDerived: true, endPrecision: 'day', endDerived: true,
    };
  });
  return { source: SOURCE, units, dropped: [] };
}
