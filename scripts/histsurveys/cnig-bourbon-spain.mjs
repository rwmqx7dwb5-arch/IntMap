import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';
import { readDbf, readShp, shapefileParts, zipEntries } from '../lib/elections-geo.mjs';

const archive = 'Espana_Organizacion-administrativa-y-territorial-borbonica_1700-1799_mapa_14003_spa.zip';
const hash = '33b5fc8ca19ba7b84b0c585c837ea944187c00648d2b572d3564b585380d8444';
const download = `https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-cnig-14003-33b5fc8ca19b/${archive}`;
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'cnig-bourbon-spain', hash + '.zip');
const catalogue = `https://centrodedescargas.cnig.es/CentroDescargas/busquedaRedirigida.do?ruta=PUBLICACION_CNIG_DATOS_VARIOS%2FaneTematico%2F${archive}`;
const census = 'https://www.ine.es/dyngs/PUB/es/index.htm?cid=1442';
const nomenclator = 'https://www.cervantesvirtual.com/portales/baltasar_gracian/obra/espana-dividida-en-provincias-e-intendencias-y-subdividida-en-partidos-corregimientos-alcaldias-mayores-gobiernos-politicos-y-militares--0/';

export const SOURCE = {
  key: 'cnig-bourbon-spain',
  publisher: 'Instituto Geográfico Nacional (Spain), Atlas Nacional de España',
  title: 'Bourbon Spain — civil divisions in the 1787 reference year',
  url: catalogue,
  download,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: catalogue,
  citation: 'Obra derivada de Mapas temáticos del ANE 2006-2026 CC BY 4.0 Instituto Geográfico Nacional. Participantes: https://www.ign.es/resources/ane/participantes.pdf. Hoja 14003, compilación científica de Daniel Galván Desvaux.',
  basis: {
    en: 'Generalized administrative outlines at 1:6,500,000. Province and chartered-territory polygons follow the printed map and its boundary layer dated 1787. The Floridablanca census and the original royal register attest civil affiliations. Dates cover the reference year and do not assert the creation or dissolution of the units.',
    jp: '縮尺650万分の1の概略境界。県とフエロ領は印刷図と1787年の境界線に基づきます。所属はフロリダブランカの国勢調査と王室の地名録で照合しました。表示期間は資料の基準年です。',
  },
  additionalSource: {
    url: nomenclator,
    title: { en: 'Royal register of provinces and intendancies (1789 edition)', jp: '王室の県・インテンデンシア地名録（1789年刊）' },
  },
};

// The printed map expands these DBF abbreviations on the corresponding fragments.
const expanded = new Map([
  ['Va.', 'Valladolid'], ['P.', 'Palencia'], ['To.', 'Toro'], ['Bu.', 'Burgos'],
  ['V.', 'Valencia'], ['M.', 'Madrid'], ['Á.', 'Ávila'], ['S.', 'Segovia'],
  ['Cu.', 'Cuenca'], ['L.M.', 'La Mancha'], ['T.', 'Toledo'], ['C.', 'Cataluña'],
]);
const chartered = new Set(['Álava', 'Guipúzcoa', 'Vizcaya', 'Reino de Navarra']);
const withheld = new Map([
  ['n_p', 'Other states or unnamed background in the source'],
  ['Sevilla', 'The generalized outline covers British Gibraltar in 1787'],
  ['Territorios africanos', 'Combined caption does not identify the individual surveyed African jurisdictions'],
]);

function checked(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== hash) {
    throw new Error('CNIG sheet 14003 differs from the archived original');
  }
  return bytes;
}

export async function fetchRaw() {
  const response = await fetch(download, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`CNIG 14003: HTTP ${response.status}`);
  const bytes = checked(Buffer.from(await response.arrayBuffer()));
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

export async function harvest() {
  const entries = zipEntries(zipEntries(checked(await fs.readFile(cache))).get('datos.zip'));
  const boundary = shapefileParts(entries, 'se89_6m5_histo_territoriosxviii_l_x_17870101-17870102');
  const boundaries = readDbf(boundary.dbf);
  if (boundaries.length !== 114 || !boundaries.every(row => row.fecha_alta === '17870101')) {
    throw new Error('CNIG 14003: date of the corresponding boundary layer differs');
  }

  const groups = new Map();
  const dropped = [];
  for (const [frame, expected] of [['x', 71], ['y', 8]]) {
    const parts = shapefileParts(entries, `se89_6m5_histo_territoriosxviii_a_${frame}_17000101-17990101`);
    if (!parts.prj.toString('utf8').includes('GCS_ETRS_1989')) {
      throw new Error('CNIG 14003: expected ETRS89 geographic coordinates');
    }
    const rows = readDbf(parts.dbf);
    const geometries = readShp(parts.shp);
    if (rows.length !== expected || geometries.length !== expected) {
      throw new Error(`CNIG 14003: incomplete frame ${frame}`);
    }
    rows.forEach((row, index) => {
      const name = expanded.get(row.rotulo) || row.rotulo;
      const id = `${frame}-${row.objectid}`;
      const reason = withheld.get(name);
      if (reason) {
        dropped.push({ id, name, reason });
        return;
      }
      const geometry = geometries[index];
      if (!name || !geometry || (!expanded.has(row.rotulo) && !/^(provincia|territorio foral)$/i.test(row.t_area))) {
        throw new Error(`CNIG 14003: unsupported civil area ${id}`);
      }
      if (!groups.has(name)) groups.set(name, { ids: [], polygons: [] });
      const group = groups.get(name);
      group.ids.push(id);
      group.polygons.push(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
    });
  }
  const units = [...groups].map(([name, { ids, polygons }]) => ({
    id: ids.join('+'),
    name,
    names: { es: name },
    kind: chartered.has(name) ? 'territorio foral' : 'provincia',
    coords: polygonClipping.union(...polygons),
    sovereign: 'ESP',
    start: '1787-01-01',
    startPrecision: 'year',
    startDerived: true,
    startBasis: `Reference year of the boundary layer, independently attested by the 1787 Floridablanca census (${census})`,
    end: '1788-01-01',
    endPrecision: 'year',
    endDerived: true,
    endBasis: 'End of the reference year',
  }));
  return { units, dropped };
}
