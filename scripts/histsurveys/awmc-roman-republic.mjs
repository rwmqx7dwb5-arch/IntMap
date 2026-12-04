import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';

const layer = 'https://services1.arcgis.com/GWbDzXVIBphv2Dgx/ArcGIS/rest/services/Roman_Empire_Cultural_Shapefiles/FeatureServer/26';
const download = layer + '/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson';
const hash = '8d6228c396a20169f80b8a5d2818e0dee64c397a8531e4bb4270841ecadc1bd4';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'awmc-roman-republic', hash + '.geojson');
const licenceEvidence = 'https://github.com/AWMC/geodata';
const companion = 'https://www.cambridge.org/core/services/aop-cambridge-core/content/view/72F9A38F210BBF2B5FD9F7EF6AC59DBB/9781139424783c2_p19-53_CBO.pdf';

export const SOURCE = {
  key: 'awmc-roman-republic',
  publisher: 'Ancient World Mapping Center, University of North Carolina at Chapel Hill',
  title: 'Roman Republic, 60 BCE — selected provincial outlines (approximate)',
  url: layer,
  download,
  licence: 'ODbL 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  licenceStatedAt: licenceEvidence,
  shareAlike: true,
  citation: `Ancient World Mapping Center, Roman Empire Cultural Shapefiles, roman_empire_bc_60_extent (layer 26); Barrington Atlas of the Greek and Roman World and AWMC modifications to OpenStreetMap (${licenceEvidence}). IntMap selected regions that correspond to provincial jurisdictions in the Cambridge Companion to the Roman Republic (${companion}, 2nd ed., p. 36), joined the islands of Sardinia and Corsica, and simplified the overview. The outlines are approximate and depict the source's 60 BCE snapshot.`,
};

function checked(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== hash) {
    throw new Error('AWMC, 60 BCE: retrieved layer differs from the reviewed snapshot');
  }
  return bytes;
}

export async function fetchRaw() {
  const response = await fetch(download, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`AWMC, 60 BCE: HTTP ${response.status}`);
  const bytes = checked(Buffer.from(await response.arrayBuffer()));
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

// Source labels marked on the reviewed map and their Roman jurisdictions. Italy was
// not a province. The Spain and Pontus & Cilicia faces combine separate commands.
// The date of unification of Crete and Cyrene is disputed, so a single line dated
// to 60 BCE would imply a settlement that the record does not establish.
const jurisdictions = [
  ['Africa'],
  ['Asia'],
  ['Transalpine Gaul'],
  ['Macedonia'],
  ['Sicily'],
  ['Syria'],
  ['Sardinia and Corsica', 'Sardinia', 'Corsica'],
];

export async function harvest() {
  const { features } = JSON.parse(checked(await fs.readFile(cache)));
  const named = new Map();
  for (const { properties, geometry } of features) {
    const region = properties.Region_name;
    if (!region) continue;
    if (named.has(region)) throw new Error(`AWMC, 60 BCE: duplicate source region ${region}`);
    named.set(region, { id: properties.OBJECTID, geometry });
  }
  const units = jurisdictions.map(([name, ...labels]) => {
    const parts = (labels.length ? labels : [name]).map(label => {
      const part = named.get(label);
      if (!part) throw new Error(`AWMC, 60 BCE: missing named region ${label}`);
      return part;
    });
    return {
      id: parts.map(p => p.id).join('+'),
      name,
      coords: polygonClipping.union(...parts.map(({ geometry }) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)),
      kind: 'provincia',
      sovereign: 'ROMAN-REPUBLIC',
      // Chronos uses astronomical numbering. The historical year 60 BCE is -59.
      start: '-0059-01-01',
      startPrecision: 'year',
      startDerived: true,
      startBasis: 'Reference year of the AWMC reconstruction (60 BCE); boundary approximate',
      end: '-0058-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the reference year for the reconstructed snapshot',
    };
  });
  return { units, dropped: [] };
}
