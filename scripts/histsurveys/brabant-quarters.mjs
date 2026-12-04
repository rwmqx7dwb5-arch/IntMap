import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';

const doi = 'https://doi.org/10.34894/UWMSLX';
const study = 'https://pure.uva.nl/ws/files/70237586/9789048551804.pdf#page=147';
const download = 'https://dataverse.nl/api/access/datafile/638130';
const hash = 'cf46259cf32e878ef0917bbc07a0181329eb4a9d79492aed65eb8e2bed84ed0b';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'brabant-quarters', hash + '.geojson');

export const SOURCE = {
  key: 'brabant-quarters',
  publisher: 'Arend Elias Oostindiër and Rombert Stapel',
  title: 'Duchy of Brabant, six fiscal quarters in 1374',
  url: doi,
  download,
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  licenceStatedAt: doi,
  shareAlike: true,
  citation: `Oostindiër and Stapel, Duchy of Brabant GIS Collection, V4 (${doi}); Demographic Shifts and the Politics of Taxation in the Making of Fifteenth-Century Brabant (${study}, p. 145, fig. 5.1). IntMap dissolves the source's uncontested Brabant polygons by the documented 1374 quarter assignment, and simplifies the overview. The boundaries are reconstructed and refer to the 1374 count.`,
};

function checked(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== hash) {
    throw new Error('Brabant quarters: download differs from the reviewed V4 geometry');
  }
  return bytes;
}

export async function fetchRaw() {
  const response = await fetch(download, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`Brabant quarters: HTTP ${response.status}`);
  const bytes = checked(Buffer.from(await response.arrayBuffer()));
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

export async function harvest() {
  const { features, crs } = JSON.parse(checked(await fs.readFile(cache)));
  if (crs?.properties?.name !== 'urn:ogc:def:crs:OGC:1.3:CRS84') {
    throw new Error('Brabant quarters: expected CRS84');
  }
  // Maastricht, shared jurisdictions and areas administered separately are outside the six quarters.
  const quarters = new Map(['Antwerp', 'Brussels', 'Leuven', "'s-Hertogenbosch",
    'Tienen', 'Walloon Brabant'].map(name => [name, []]));
  for (const { properties, geometry } of features) {
    const group = quarters.get(properties['1374ADM3']);
    if (properties.ADM1 !== 'BR' || !group) continue;
    group.push(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
  }
  const units = [...quarters].map(([name, polygons]) => {
    if (!polygons.length) throw new Error(`Brabant quarters: no places recorded for ${name}`);
    return {
      id: name,
      name,
      coords: polygonClipping.union(...polygons),
      kind: 'fiscal quarter of the Duchy of Brabant',
      sovereign: 'BRABANT',
      start: '1374-01-01',
      startPrecision: 'year',
      startDerived: true,
      startBasis: `Reference year of the Brabant adult count; quarter assignment reconstructed by Oostindiër and Stapel (${study})`,
      end: '1375-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the reference year for the reconstruction',
    };
  });
  return { units, dropped: [] };
}
