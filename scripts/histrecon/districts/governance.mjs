/* The district builder and the governance gate identify these records by their output paths. */
import { DISTRICT_GOVERNANCE_FACTS } from './governance-facts.mjs';

const NORTHERN_COAST = {
  publisher: 'OpenStreetMap contributors and Wambacher, via geoBoundaries (William & Mary geoLab)',
  url: 'https://github.com/wmgeolab/geoBoundaries/raw/9469f09/releaseData/gbOpen/RUS/ADM2/geoBoundaries-RUS-ADM2.geojson',
  licence: 'ODbL 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: true,
  creditRequired: true,
  paidBy: 'geoBoundaries RUS ADM2 — OpenStreetMap contributors and Wambacher',
};
const CODH = {
  publisher: 'ROIS-DS Center for Open Data in the Humanities (CODH)',
  url: 'https://geoshape.ex.nii.ac.jp/city/',
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  attribution: true,
  creditRequired: true,
  paidBy: 'CODH — Historical Administrative Areas Dataset Beta',
};
const TSUKUBA = {
  publisher: 'University of Tsukuba, Murayama Laboratory',
  url: 'https://giswin.geo.tsukuba.ac.jp/teacher/murayama/data_map.html',
};
const N03 = {
  publisher: 'Ministry of Land, Infrastructure, Transport and Tourism (Japan)',
  url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2015.html',
};
const GSI_WATER = {
  publisher: 'Geospatial Information Authority of Japan',
  url: 'https://maps.gsi.go.jp/development/vt_expt.html',
  licence: 'Japan Public Data License 1.0',
  licenceUrl: 'https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html',
  attribution: true,
  paidBy: 'Geospatial Information Authority of Japan — experimental vector tiles (water areas)',
};
const GAZETTE = {
  publisher: 'National Diet Library Digital Collections',
  url: 'https://dl.ndl.go.jp/pid/2955319/1/8',
};
const CHISHIMA_PROCLAMATION = {
  publisher: 'National Diet Library Digital Collections',
  url: 'https://dl.ndl.go.jp/pid/787956/1/53',
};
const KARAFUTO_MAP = {
  publisher: 'National Archives of Japan',
  url: 'https://www.digital.archives.go.jp/item/1228954',
  attribution: true,
  paidBy: '国立公文書館所蔵『樺太要覧』巻末「樺太全圖」',
};
const OSM_COAST = {
  publisher: 'OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
  licence: 'ODbL 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: true,
  creditRequired: true,
  paidBy: 'OpenStreetMap contributors — selected physical coastlines',
};
const KARAFUTO_LAW = {
  publisher: 'Karafuto Agency, National Diet Library Digital Collections',
  url: 'https://dl.ndl.go.jp/pid/1445880/1/10',
};
const WA_ROAD_MAP = {
  publisher: 'Department of Lands and Surveys, held by the State Library of Western Australia',
  url: 'https://purl.slwa.wa.gov.au/slwa_b2158771_2',
};
const WA_BOUNDARY_REGISTER = {
  publisher: 'Western Australian Electoral Boundaries',
  url: 'https://www.boundaries.wa.gov.au/sites/default/files/documents/2011/reports/2011_municipal_boundary_amendment_register_web.pdf',
};
const WA_GAZETTE = 'https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/';
const WA_GAZETTE_PUBLISHER = 'Western Australian Government Gazette';
const WA_GAZETTES = [
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1900_026a.pdf/%24FILE/Gg1900_026a.pdf?OpenElement=#page=21' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1900_031a.pdf/%24FILE/Gg1900_031a.pdf?OpenElement=#page=16' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1902_015a.pdf/%24FILE/Gg1902_015a.pdf?OpenElement=#page=2' },
];
const WA_SOUTH_PERTH_PLAN = {
  publisher: 'State Library of Western Australia',
  url: 'https://purl.slwa.wa.gov.au/slwa_b1631345_1.pdf?force=#page=43',
};
const WA_COAST = {
  publisher: 'Geoscience Australia',
  url: 'https://www.dea.ga.gov.au/products/dea-coastlines',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: true,
  creditRequired: true,
  paidBy: 'Geoscience Australia — Digital Earth Australia Coastlines (1988)',
};
const KIMBERLEY_COAST = {
  publisher: 'Geoscience Australia',
  url: 'https://ecat.ga.gov.au/geonetwork/srv/api/records/a05f7892-eae3-7506-e044-00144fdd4fa6',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: true,
  creditRequired: true,
  paidBy: 'Geoscience Australia — GEODATA COAST 100K 2004',
};
const WA_ROAD_MAP_1898 = {
  publisher: 'Department of Lands and Surveys, held by the State Library of Western Australia',
  url: 'https://purl.slwa.wa.gov.au/slwa_b1785522_3',
};
const KIMBERLEY_GAZETTES = [
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1878_006.pdf/%24FILE/Gg1878_006.pdf?OpenElement=#page=2' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1887_007.pdf/%24FILE/Gg1887_007.pdf?OpenElement=#page=6' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1890_047.pdf/%24FILE/Gg1890_047.pdf?OpenElement=#page=1' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1896_046.pdf/%24FILE/Gg1896_046.pdf?OpenElement=#page=7' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1899_016a.pdf/%24FILE/Gg1899_016a.pdf?OpenElement=#page=35' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1901_001.pdf/%24FILE/Gg1901_001.pdf?OpenElement=#page=5' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1901_074a.pdf/%24FILE/Gg1901_074a.pdf?OpenElement=#page=39' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1915_001.pdf/%24FILE/Gg1915_001.pdf?OpenElement=#page=1' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1918_029b.pdf/%24FILE/Gg1918_029b.pdf?OpenElement=#page=27' },
  { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1918_029b.pdf/%24FILE/Gg1918_029b.pdf?OpenElement=#page=57' },
];
const AUSTRALIAN_FEDERATION = {
  publisher: 'Federal Register of Legislation',
  url: 'https://www.legislation.gov.au/C2004Q00685/latest/text',
};
const DISTRICT_CADENCE_BASIS = {
  kind: 'stated',
  observed: 'The reconstruction cites period documents and identifies its input editions in the district facts.',
  expires: 'Rebuild when a source edition, an evidentiary finding or the reconstructed geometry changes.',
};
const ODBL = {
  licence: 'ODbL 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  creditRequired: true,
};
const SHARED = {
  publisher: 'IntMap',
  schema: 'Historical district bundle v1 (scripts/build-hist-admin-districts.mjs --check)',
  resolution: 'The coordinate precision of the selected source geometry or documented map reconstruction. The end day is exclusive. Each row carries the source precision and identifies a derived date bound.',
  completeness: 'Coverage is limited to the administrative units and intervals with evidence of both geographic extent and jurisdiction.',
  priority: { rank: 'per-record', over: 'Administrative records establish membership and dates; the geometry inputs are used on the ground and dates the evidence supports.' },
  cadence: 'static',
  cadenceBasis: {
    ...DISTRICT_CADENCE_BASIS,
    canon: 'scripts/histrecon/districts/east-asia.json',
  },
  builtBy: 'scripts/build-hist-admin-districts.mjs',
};
const CHISHIMA = {
  ...SHARED,
  retrievedAt: '2026-12-04',
  retrievalBasis: 'Pinned geographic input editions retrieved by the district build on 2026-12-04 UTC (Actions run 47385157960).',
};
const KARAFUTO = {
  ...SHARED,
  ...ODBL,
  retrievedAt: '2026-12-04',
  retrievalBasis: 'Official map foldout and physical coastline inputs collected and checked on 2026-12-04 UTC (Actions run 47396967144).',
  cadenceBasis: { ...DISTRICT_CADENCE_BASIS, canon: 'scripts/histrecon/districts/karafuto.json' },
  upstreams: [KARAFUTO_MAP, KARAFUTO_LAW, NORTHERN_COAST, OSM_COAST],
};
const WA_ROAD_DISTRICTS = {
  ...SHARED,
  licence: 'Per component',
  licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',
  creditRequired: true,
  retrievedAt: '2026-12-04',
  retrievalBasis: 'Historical maps, gazettes, cadastre and coastline inputs collected and checked on 2026-12-04 UTC (Actions run 47410672944).',
  extent: 'Four surveyed local road districts in Western Australia, including the successor municipality of South Perth.',
  method: 'The gazettes establish the district extent and effective date. The reconstruction registers boundaries from the government road district map and the South Perth cadastre. Minilya uses the 1988 Digital Earth Australia mean sea level shoreline as a geographic proxy.',
  accuracy: 'The South Perth cadastral fit has a 0.319 km residual. Minilya has inland chart differences of 8.0–15.1 km at two independent landmarks.',
  cadenceBasis: { ...DISTRICT_CADENCE_BASIS, canon: 'scripts/histrecon/districts/western-australia.json' },
  upstreams: [WA_ROAD_MAP, ...WA_GAZETTES, WA_BOUNDARY_REGISTER, WA_SOUTH_PERTH_PLAN, WA_COAST],
};
const KIMBERLEY = {
  ...SHARED,
  licence: 'Per component',
  licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',
  creditRequired: true,
  retrievedAt: '2026-12-04',
  retrievalBasis: 'Pinned reconstruction inputs checked by the district build on 2026-12-04 UTC (Actions run 47416171001).',
  extent: 'Kimberley Goldfields, West Kimberley, and East Kimberley, including the gazetted names Hall’s Creek and Wyndham.',
  method: 'The gazettes and 1898 road-district map establish legal limits. Statutory meridians and parallels delimit the mapped land. GEODATA COAST 100K 2004 supplies the physical shoreline proxy.',
  resolution: 'Exterior land coordinates retain the source precision rounded to seven decimals. The mainland legal edges have matching vertices at quarter-degree intervals. Date ends are exclusive.',
  accuracy: 'The physical shore uses the mapped mean high water, and tidal inlets, mangroves and river mouths may have shifted. The 1900 districts cover 349,737 km² on the map sphere or approximately 347,811 km² on the WGS 84 ellipsoid.',
  cadenceBasis: { ...DISTRICT_CADENCE_BASIS, canon: 'scripts/histrecon/districts/western-australia-kimberley.json' },
  upstreams: [WA_ROAD_MAP_1898, KIMBERLEY_COAST, ...KIMBERLEY_GAZETTES, AUSTRALIAN_FEDERATION, WA_BOUNDARY_REGISTER],
};
const NULLAGINE_AND_BAMBOO = {
  ...SHARED,
  licence: 'Per component',
  licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',
  creditRequired: true,
  retrievedAt: '2026-12-05',
  retrievalBasis: 'Fixed archival map tiles, government gazettes, Geoscience Australia coast and Landgate survey controls identify the inputs for the two outlines.',
  extent: 'Bamboo Road District from 4 September 1896 and Nullagine Road District from 8 July 1898, through the day before their boundary redescription on 18 March 1904.',
  method: 'The gazetted survey lines meet along the parallel of Mount Edgar east to 129° E. Nullagine uses the 1898 road district map west of Mount Edgar and the period mean Tropic of Capricorn on the south. Bamboo uses the gazetted latitude, meridian and survey controls with the Geoscience Australia mainland shoreline.',
  resolution: 'Archival map scale for the unresolved western Nullagine link, gazetted axes located on survey controls, and the 1:100,000 mainland coast. Ends are exclusive.',
  accuracy: 'The districts share 916.88 km of the statutory Mount Edgar parallel without area overlap. The western Nullagine link remains approximate. The modern coastline represents the physical coast in the Bamboo outline.',
  cadenceBasis: { ...DISTRICT_CADENCE_BASIS, canon: 'scripts/histrecon/districts/western-australia-nullagine.json' },
  upstreams: [
    WA_ROAD_MAP_1898,
    KIMBERLEY_COAST,
    { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1896_046.pdf/%24FILE/Gg1896_046.pdf?OpenElement=#page=9' },
    { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1898_039.pdf/%24FILE/Gg1898_039.pdf?OpenElement=#page=27' },
    { publisher: WA_GAZETTE_PUBLISHER, url: WA_GAZETTE + 'gg1904_016a.pdf/%24FILE/Gg1904_016a.pdf?OpenElement=#page=13' },
    { publisher: 'Landgate', url: 'https://gola.es.landgate.wa.gov.au/gola/gola.exe/stationsummary?PointNo=113102&Option=View' },
    { publisher: 'Landgate', url: 'https://gola.es.landgate.wa.gov.au/gola/gola.exe/stationsummary?PointNo=113770&Option=View' },
    { publisher: 'National Archives of Australia', url: 'https://www.foundingdocs.gov.au/resources/transcripts/wa9_doc_1890.pdf#page=1' },
    { publisher: 'United States Naval Observatory', url: 'https://aa.usno.navy.mil/downloads/Circular_179.pdf' },
    AUSTRALIAN_FEDERATION,
  ],
};

export const GOVERNANCE = {
  'data/hist-admin-recon-east-asia-a2.js': {
    ...CHISHIMA,
    licence: 'Per component',
    licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',
    creditRequired: true,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-east-asia-a2.js'],
    paidBy: 'IntMap — Chishima district data',
    extent: 'Source-supported historical county divisions of Chishima.',
    method: 'IntMap reconstructs local divisions from documented island membership and period boundaries. Each record gives the applicable licence for its geometry and cites the administrative documents separately.',
    accuracy: 'The northern island outlines show physical coasts, while the period documents establish historical membership. Boundary traces and reconstructed extents identify their own sources.',
    upstreams: [NORTHERN_COAST, OSM_COAST, CHISHIMA_PROCLAMATION, CODH, TSUKUBA, N03, GAZETTE, GSI_WATER],
  },
  'data/hist-admin-recon-east-asia-a3.js': {
    ...CHISHIMA,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-east-asia-a3.js'],
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    creditRequired: true,
    paidBy: 'IntMap — Chishima village data',
    extent: 'Source-supported historical municipal divisions of the southern Chishima Islands.',
    method: 'The CODH Historical Administrative Areas Dataset Beta supplies outlines. Dated Japanese government records establish the municipal status and applicable periods.',
    accuracy: 'The municipal outlines are historical reconstructions and cite the geographic dataset used for the applicable edition.',
    upstreams: [CODH, TSUKUBA, N03, GAZETTE, GSI_WATER],
  },
  'data/hist-admin-recon-karafuto-a2.js': {
    ...KARAFUTO,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-karafuto-a2.js'],
    paidBy: 'IntMap — southern Karafuto subprefecture and district data',
    extent: 'Sixteen districts and nine subprefectures of southern Karafuto recorded in the 1924 administrative map.',
    method: 'Digitized and georeferenced county lines in the dated official foldout. Each subprefecture consists of its legally assigned counties.',
    accuracy: 'The archive map geometry has an independent coastal RMS residual of 1.73 km and maximum residual of 6.10 km. Two named detached islands use independently identified physical shorelines.',
  },
  'data/hist-admin-recon-karafuto-a3.js': {
    ...KARAFUTO,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-karafuto-a3.js'],
    paidBy: 'IntMap — southern Karafuto village data',
    extent: 'Three southern Karafuto villages whose formally defined jurisdiction covers their entire county.',
    method: 'Reuses the county footprints only where the legally stated municipal jurisdiction covers the entire county.',
    accuracy: 'The date and district membership follow the official notices; the inherited geographic precision is that of the mapped counties.',
  },
  'data/hist-admin-recon-western-australia-a1.js': {
    ...WA_ROAD_DISTRICTS,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-a1.js'],
    paidBy: 'IntMap — Western Australia road district data (colony)',
  },
  'data/hist-admin-recon-western-australia-a2.js': {
    ...WA_ROAD_DISTRICTS,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-a2.js'],
    paidBy: 'IntMap — Western Australia road district and municipal data (state)',
  },
  'data/hist-admin-recon-western-australia-kimberley-a1.js': {
    ...KIMBERLEY,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-kimberley-a1.js'],
    paidBy: 'IntMap — Kimberley road district data (colony)',
  },
  'data/hist-admin-recon-western-australia-kimberley-a2.js': {
    ...KIMBERLEY,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-kimberley-a2.js'],
    paidBy: 'IntMap — Kimberley road district data (state)',
  },
  'data/hist-admin-recon-western-australia-nullagine-a1.js': {
    ...NULLAGINE_AND_BAMBOO,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-nullagine-a1.js'],
    paidBy: 'IntMap — Nullagine and Bamboo road district data (colony)',
  },
  'data/hist-admin-recon-western-australia-nullagine-a2.js': {
    ...NULLAGINE_AND_BAMBOO,
    ...DISTRICT_GOVERNANCE_FACTS['data/hist-admin-recon-western-australia-nullagine-a2.js'],
    paidBy: 'IntMap — Nullagine and Bamboo road district data (state)',
  },
};
