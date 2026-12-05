/* A dated interior boundary divides one Natural Earth atom. Its original id
   names the remainder; dossiers assign both parts to reunite the old unit. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import pc from 'polygon-clipping';
import * as naturalEarth from './ne-admin1.mjs';

export const SET = 'ne-admin1-dated-parts@2026-12-04';
export const SOURCE = {
  publisher: 'OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
  licence: 'Open Database License 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: true,
  creditRequired: true,
  creditRow: 'OpenStreetMap contributors — archived administrative boundaries used in dated subdivisions (ODbL 1.0)',
};
export const MAP_ATTRIBUTION = `<a href="${SOURCE.url}" target="_blank" rel="noopener">© ${SOURCE.publisher}</a> (<a href="${SOURCE.licenceUrl}" target="_blank" rel="noopener">ODbL 1.0</a>)`;
const PARTS = JSON.parse(readFileSync(new URL('./dated-subdivision-parts.json', import.meta.url), 'utf8'));

export function sourceParts(countries) {
  return PARTS.filter((part) => countries.includes(part.country)).map((part) => ({
    dataset: `${part.name} — OpenStreetMap boundary on ${part.snapshot}`,
    url: part.sourceUrl,
    year: part.snapshot.slice(0, 4),
    source: SOURCE.publisher,
    licence: SOURCE.licence,
    licenceUrl: SOURCE.licenceUrl,
  }));
}

export async function catalogue(countries) {
  const base = await naturalEarth.catalogue();
  const result = Object.fromEntries((countries ?? Object.keys(base)).map((country) => {
    const rows = base[country];
    if (!rows) throw new Error(`${SET}: no Natural Earth atoms for ${country}`);
    return [country, rows.slice()];
  }));
  for (const { country, parent, id, name } of PARTS) {
    const rows = result[country];
    if (!rows) continue;
    if (!rows.some((row) => row.id === parent) || rows.some((row) => row.id === id)) {
      throw new Error(`${SET}: ${id} cannot divide ${parent} in ${country}`);
    }
    rows.push({ id, name });
  }
  return result;
}

function archivedPolygon({ file, id, sha256 }) {
  const bytes = readFileSync(new URL(file, import.meta.url));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${SET}: checksum changed for ${id}`);
  const fc = JSON.parse(bytes);
  const geometry = fc.features?.[0]?.geometry;
  if (fc.type !== 'FeatureCollection' || fc.features.length !== 1 || geometry?.type !== 'Polygon') {
    throw new Error(`${SET}: ${id} must have one archived polygon`);
  }
  return [geometry.coordinates];
}

export function subtractPart(parent, part, id) {
  // Compare against the remaining parent so that two archived parts cannot overlap.
  if (pc.difference(part, parent).length) throw new Error(`${SET}: ${id} extends outside its remaining parent`);
  const remainder = pc.difference(parent, part);
  if (!remainder.length) throw new Error(`${SET}: ${id} would remove its parent entirely`);
  return remainder;
}

export async function geometries(countries) {
  const rows = Object.values(await catalogue(countries)).flat();
  const base = await naturalEarth.geometries();
  const result = new Map(rows.filter(({ id }) => base.has(id)).map(({ id }) => [id, base.get(id)]));
  for (const part of PARTS) {
    if (!result.has(part.parent)) continue;
    const polygon = archivedPolygon(part);
    result.set(part.parent, subtractPart(result.get(part.parent), polygon, part.id));
    result.set(part.id, polygon);
  }
  return result;
}
