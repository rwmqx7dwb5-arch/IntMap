/* ============================================================================
 *  Atlas `geo.imageChange` と `geo.similar` の埋め込み版の本体   (js/imagery-change-atlas.js)
 * ----------------------------------------------------------------------------
 *  能力表の項目は js/atlas-cap-geo.js。ここは Atlas の chunk に遅延で入り、起動時には読まれない。
 *  画像の探索・読み出し・比較は js/imagery-change-io.js と js/imagery-change.js。ここは場所の解決・回答の組み立て・
 *  結果のデータセット登録（`gis.dataset`。以後 map.drawDataset などの操作が同じ id で使える）だけを持つ。
 *  ⚠ 回答は必ず根拠（どの画像・どの手順・何画素が使えたか）と、画像から推定した値であることの制約を述べる。
 * ==========================================================================*/
import { pct, LIMITS } from './imagery-change.js';
import { R, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

let ioCache = null;
async function getIO() {
  if (ioCache) return ioCache;
  try { await window.IntMapLazy.need('gisCore'); } catch (_) { /* named below */ }
  const warp = window.IntMapGisWarp, crs = window.IntMapGisCrs;
  if (!warp || !crs) return null;
  const { makeGisCog } = await import('./gis-cog.js');
  const { makeImageryChange } = await import('./imagery-change-io.js');
  const cog = makeGisCog({ warp, crs });
  ioCache = makeImageryChange({ readWindow: (u, o) => cog.readWindow(u, o) });
  return ioCache;
}

/* 種類・拒否理由の文は L(英, 日) の呼び出しで持つ（隣接した対の表にしない: 言語の組が 1 か所の表に溜まると i18n の計器の視野から外れる） */
const kindLabel = (kind, L) => (kind === 'optical' ? L('optical (Sentinel-2)', '光学（Sentinel-2）') : kind === 'sar' ? L('radar (Sentinel-1)', 'レーダー（Sentinel-1）')
  : kind === 'landcover' ? L('land cover (annual)', '土地被覆（年次）') : kind === 'embedding' ? L('satellite embedding (AlphaEarth)', '衛星埋め込み（AlphaEarth）') : null);
const KINDS = ['optical', 'sar', 'landcover', 'embedding'];
const whyText = (why, L) => (why === 'no-scene' ? L('No image of that kind was found for that place and period.', 'その場所・期間に該当する画像が見つかりませんでした。')
  : why === 'no-scene-pair' ? L('No distinct acquisitions in chronological order met the comparison dates.', '指定された日付条件で、撮影順が正しい別々の画像を確保できませんでした。')
  : why === 'no-usable-scene' ? L('Every candidate scene was unreadable or fully clouded at that place.', '候補の画像がすべて読めないか、雲に覆われていました。')
  : why === 'bad-period' ? L('Give both times as a year (YYYY) or a date (YYYY-MM-DD).', '前後の時期を年（YYYY）か日付（YYYY-MM-DD）で指定してください。')
  : why === 'year-out-of-range' ? L('The satellite embedding exists for 2017 to 2025 only.', '衛星埋め込みがあるのは 2017〜2025 年だけです。')
  : why === 'no-tile' ? L('The embedding product has no tile at that place (open ocean or ice).', 'その場所に埋め込みのタイルがありません（外洋・氷上など）。')
  : why === 'bad-bounds' ? L('Give geographic bounds with a positive latitude and longitude span.', '緯度・経度ともに幅のある地理範囲を指定してください。')
  : why === 'TOO_FEW_VALID' ? L('Too few pixels were usable in both images (cloud, no-data) to say anything.', '両方の画像で使える画素が少なすぎて、何も言えません。') : null);
/* 場所 → 範囲 [w,s,e,n]。bounds が無ければ place か lat/lng のまわりの正方形（sideKm、既定 3 km）。 */
async function boundsOf(a, K, signal) {
  if (Array.isArray(a.bounds) && a.bounds.length === 4 && a.bounds.every((v) => isFinite(+v))) return { bounds: a.bounds.map(Number), name: a.place || '' };
  const ref = (a.lat != null && a.lng != null) ? { lat: +a.lat, lng: +a.lng, name: String(a.place || '') } : (a.place ? await K.geocode(a.place, { signal }) : null);
  if (!ref) return null;
  const side = +a.sideKm > 0 ? +a.sideKm : 3, dLat = side / 2 / 111.32, dLng = side / 2 / (111.32 * Math.max(0.05, Math.cos(ref.lat * Math.PI / 180)));
  return { bounds: [ref.lng - dLng, Math.max(-90, ref.lat - dLat), ref.lng + dLng, Math.min(90, ref.lat + dLat)], name: ref.name || a.place || (ref.lat.toFixed(3) + ', ' + ref.lng.toFixed(3)), centre: ref };
}

function resultBands(r, L) {
  const measured = r.change || r.transitions;
  const category = (role, name, classes, cells) => ({
    role, cells, band: { name, unit: null, nodata: null, categorical: true, classification: classes },
  });
  const coverage = category('observation', L('Observation coverage', '観測範囲'), {
    0: L('Neither date', '両時点とも欠測'), 1: L('Before only', '前のみ観測'),
    2: L('After only', '後のみ観測'), 3: L('Both dates', '両時点で観測'),
  }, Float32Array.from(measured.mask));
  if (r.transitions) return [
    category('transition', L('Land cover class change', '土地被覆分類の変化'), {
      0: L('Same class', '同じ分類'), 1: L('Changed class', '分類が変化'),
    }, measured.flag),
    coverage,
  ];
  const unit = r.kind === 'sar' ? 'dB' : r.kind === 'embedding' ? 'cosine distance' : r.index;
  const delta = { role: 'measurement', cells: measured.diff,
    band: { name: r.kind === 'embedding' ? L('Embedding cosine distance', '埋め込みのコサイン距離') : L('Measured difference', '測定値の差'), unit, nodata: null } };
  const outlier = r.kind === 'embedding'
    ? category('outlier', L('Unusually large embedding distance', '特に大きい埋め込み距離'), {
        0: L('Within threshold', '閾値内'), 1: L('Above threshold', '閾値を超過'),
      }, measured.flag)
    : category('outlier', L('Deviation from the window median', '範囲の中央値からの外れ'), {
        '-1': L('Below lower threshold', '下側の閾値未満'), 0: L('Within thresholds', '閾値内'),
        1: L('Above upper threshold', '上側の閾値を超過'),
      }, measured.flag);
  const rows = [delta];
  if (measured.direction) rows.push(category('direction', L('Direction of measured difference', '測定値の増減'), {
    '-1': L('Decreased', '減少'), 0: L('Equal', '同値'), 1: L('Increased', '増加'),
  }, measured.direction));
  return [...rows, outlier, coverage];
}

function resultStats(r) {
  if (r.transitions) {
    const { usable, unusable, changed, changedFraction, changedKm2, changedAreaFraction, transitions, byClass } = r.transitions;
    return { usable, unusable, changed, changedFraction, changedKm2, changedAreaFraction, transitions, byClass };
  }
  const { increase, decrease, changedFraction, increaseFraction, decreaseFraction, increaseKm2, decreaseKm2,
    ...stats } = r.change.stats;
  return { ...stats, outliers: { above: increase, below: decrease, fraction: changedFraction,
    aboveFraction: increaseFraction ?? increase / stats.valid, belowFraction: decreaseFraction ?? decrease / stats.valid,
    aboveKm2: increaseKm2, belowKm2: decreaseKm2 } };
}

function registerDataset(r, title, evidence, rows, stats, data) {
  if (!data || typeof data.add !== 'function') return null;
  const lat = r.lattice;
  try {
    return data.add({
      kind: 'raster', title, sourceCrs: 'EPSG:4326', width: lat.width, height: lat.height, grid: lat.grid,
      bands: rows.map(row => row.band), read: (band = 0) => rows[band]?.cells,
      provenance: { kind: 'image-change', at: Date.now(), evidence, stats },
    });
  } catch (_) { return null; }
}

const block = (title, body) => '<div style="margin:4px 0;"><b>' + title + '</b><br>' + body + '</div>';

export async function imageChangeRun(a, K, { signal } = {}) {
  const { esc, L } = K;
  const fail = (msg, code, retryable, detail) => R(false, warn(esc(msg)), { meta: { code, category: 'data', retryable: !!retryable, produced: [], userGoalSatisfied: false, imageChange: detail } });
  const stopped = () => fail(L('Satellite analysis was stopped.', '衛星画像の分析を停止しました。'), 'CANCELLED', false);
  if (signal?.aborted) return stopped();
  const kind = KINDS.indexOf(a.kind) >= 0 ? a.kind : null;
  if (!kind) return fail(L('Choose a kind: optical, sar, landcover or embedding.', '種類を選んでください: optical・sar・landcover・embedding。'), 'INVALID_INPUT');
  if (a.before == null || a.after == null) return fail(L('Give the two times to compare: "before" and "after" (a year or a date).', '比べる 2 つの時期 "before" と "after"（年か日付）を指定してください。'), 'NEEDS_INPUT');
  const w = await boundsOf(a, K, signal);
  if (signal?.aborted) return stopped();
  if (!w) return fail(L('Where? Give a place name, a latitude and longitude, or bounds.', 'どこですか？場所の名前・緯度経度・範囲のいずれかを指定してください。'), 'NEEDS_INPUT');
  const io = await getIO();
  if (signal?.aborted) return stopped();
  if (!io) return fail(L('The raster engine could not be loaded.', 'ラスタ処理の部品を読み込めませんでした。'), 'UNAVAILABLE', true);
  const args = { bounds: w.bounds, before: a.before, after: a.after, index: a.index, polarization: a.polarization, pixelM: a.pixelM, maxPixels: a.maxPixels, maxCloud: a.maxCloud, k: a.k, windowDays: a.windowDays, eventDate: a.eventDate, signal };
  let r;
  try { r = await io[kind](args); } catch (e) { r = { ok: false, why: 'threw', detail: { message: String((e && e.message) || e).slice(0, 160) } }; }
  if (signal?.aborted || r.why === 'cancelled') return stopped();
  if (!r.ok) {
    const known = whyText(r.why, L), m = known || L('The images could not be read (' + r.why + ').', '画像を読み込めませんでした（' + r.why + '）。');
    const detail = r.detail ? ' ' + JSON.stringify(r.detail).slice(0, 400) : '';
    return fail(m + detail, String(r.why), !known, { kind, reason: r.why, detail: r.detail });
  }
  const ev = r.evidence, lat = r.lattice, nameOf = w.name || (w.bounds[1].toFixed(3) + ', ' + w.bounds[0].toFixed(3));
  const lang = L('en', 'jp'), km2 = (v) => (v == null ? '' : (v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' km²');
  let h = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(L('Change at ', '変化: ') + nameOf + ' · ' + kindLabel(kind, L)) + '</div>';
  if (kind === 'optical' || kind === 'sar') {
    const day = role => ev.scenes.find(s => s.role === role).datetime.slice(0, 10);
    h += block(esc(L('Comparison dates (UTC)', '比較日（UTC）')), esc(L('Requested: ', '指定日: ') + a.before + ' → ' + a.after)
      + '<br>' + esc(L('Acquired: ', '撮影日: ') + day('before') + ' → ' + day('after')));
  }
  if (r.change) {
    const s = r.change.stats;
    if (kind === 'embedding') {
      h += block(esc(L('Result', '結果')), esc(L(
        pct(s.changedFraction) + ' of ' + s.valid + ' valid pixels had an unusually large embedding distance (' + km2(s.increaseKm2) + ') between ' + r.years.before + ' and ' + r.years.after + '. Distance median ' + s.median.toFixed(3) + ', threshold ' + s.thresholdHigh.toFixed(3) + '.',
        '有効な ' + s.valid + ' 画素のうち ' + pct(s.changedFraction) + '（' + km2(s.increaseKm2) + '）で ' + r.years.before + ' 年と ' + r.years.after + ' 年の埋め込み距離が特に大きくなりました。距離の中央値 ' + s.median.toFixed(3) + '、閾値 ' + s.thresholdHigh.toFixed(3) + '。')));
    } else {
      const unit = kind === 'sar' ? ' dB' : '';
      h += block(esc(L('Measured differences', '測定値の差')), esc(L(
        'Of ' + s.valid + ' comparable pixels, ' + s.measuredIncrease + ' increased, ' + s.measuredDecrease + ' decreased, and ' + s.measuredUnchanged + ' had equal values. Median difference ' + s.median.toFixed(3) + unit + '.',
        '比較できた ' + s.valid + ' 画素のうち、増加 ' + s.measuredIncrease + '、減少 ' + s.measuredDecrease + '、同値 ' + s.measuredUnchanged + '。差の中央値は ' + s.median.toFixed(3) + unit + '。')));
      h += block(esc(L('Outliers within this window', '範囲内の外れ値')), esc(L(
        s.increase + ' above the upper threshold (' + km2(s.increaseKm2) + '), ' + s.decrease + ' below the lower threshold (' + km2(s.decreaseKm2) + '). Thresholds ' + s.thresholdLow.toFixed(3) + ' / ' + s.thresholdHigh.toFixed(3) + unit + '.',
        '上側の閾値を超えた画素は ' + s.increase + '（' + km2(s.increaseKm2) + '）、下側の閾値を下回った画素は ' + s.decrease + '（' + km2(s.decreaseKm2) + '）。閾値は ' + s.thresholdLow.toFixed(3) + ' / ' + s.thresholdHigh.toFixed(3) + unit + '。')));
    }
    if (s.degenerate) h += '<div>' + esc(L(
      'The median absolute deviation (MAD) is zero. The relative threshold is the median, and the comparison cannot estimate a meaningful scale of spread.',
      '中央絶対偏差（MAD）は 0 です。相対的な閾値は中央値と一致し、この比較から散らばりの尺度は推定できません。')) + '</div>';
  } else {
    const t = r.transitions, top = t.transitions.slice(0, 5).map((x) => x.fromName + ' → ' + x.toName + ' ' + x.count + ' px' + (x.km2 != null ? ' (' + km2(x.km2) + ')' : '')).join('; ');
    h += block(esc(L('Result', '結果')), esc(L(pct(t.changedFraction) + ' of ' + t.usable + ' classified pixels changed class between ' + r.years.before + ' and ' + r.years.after + (top ? '. Largest transitions: ' + top : '') + '.', t.usable + ' 画素のうち ' + pct(t.changedFraction) + ' が ' + r.years.before + ' 年と ' + r.years.after + ' 年で分類を変えました' + (top ? '。大きい遷移: ' + top : '') + '。')));
  }
  const measured = r.change || r.transitions, coverage = measured.coverage;
  const partialCoverage = coverage.completeness !== 'all';
  h += block(esc(L('Common observation coverage', '二時点の共通観測範囲')), esc(L(
    coverage.common + ' of ' + coverage.total + ' requested pixels (' + pct(coverage.commonFraction) + ', about ' + km2(coverage.commonKm2) + ') were usable in both images. ' + coverage.unobserved + ' pixels (about ' + km2(coverage.unobservedKm2) + ') could not be compared.',
    '対象の ' + coverage.total + ' 画素のうち、両時点で使えたのは ' + coverage.common + ' 画素（' + pct(coverage.commonFraction) + '、約 ' + km2(coverage.commonKm2) + '）です。残り ' + coverage.unobserved + ' 画素（約 ' + km2(coverage.unobservedKm2) + '）は比較できませんでした。')) + '<br>' + esc(L(
    'Usable inside this window: ' + pct(coverage.beforeFraction) + ' before, ' + pct(coverage.afterFraction) + ' after.',
    '指定範囲内の有効画素率は前 ' + pct(coverage.beforeFraction) + '、後 ' + pct(coverage.afterFraction) + ' です。')) +
    (coverage.commonAreaFraction == null ? '' : '<br>' + esc(L(
      'The common observations cover ' + pct(coverage.commonAreaFraction) + ' of the requested ground area.',
      '両時点で観測された地表面積は、対象範囲の ' + pct(coverage.commonAreaFraction) + ' です。'))));
  h += block(esc(L('Evidence', '根拠')), ev.scenes.map((s) => esc(s.role + ': ' + s.id + ' · ' + (s.datetime || '').slice(0, 10) + (s.cloudCover != null ? ' · ' + L('scene cloud', 'シーン全体の雲量') + ' ' + Math.round(s.cloudCover) + '%' : '') + ' · ' + (s.license || '') + (s.attribution ? ' · ' + s.attribution : ''))).join('<br>')
    + '<br>' + esc(L('Method: ', '手順: ') + ev.method) + '<br>' + esc(L('Grid: ', '格子: ') + lat.width + '×' + lat.height + ' px at about ' + lat.pixelM + ' m' + (lat.enlarged ? L(' (enlarged from ' + lat.requestedPixelM + ' m to stay within the pixel budget)', '（画素数の上限のため ' + lat.requestedPixelM + ' m から拡大）') : '') + ', nearest-neighbour resampling'));
  const cav = ev.caveats.concat(LIMITS[lang === 'jp' ? 'jp' : 'en']);
  const searchInterrupted = !!ev.quality.searchFailures?.length;
  if (searchInterrupted) cav.push(L('Some catalogue or image requests did not finish.', 'カタログや画像の一部の取得を完了できませんでした。'));
  h += '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + cav.map(esc).join('<br>') + '</div>';
  const title = (lang === 'jp' ? '画像変化 ' : 'Image change ') + kindLabel(kind, L) + ' ' + nameOf;
  const rows = resultBands(r, L);
  const stats = resultStats(r);
  if (signal) await new Promise(resolve => setTimeout(resolve, 0));
  if (signal?.aborted) return stopped();
  const ds = registerDataset(r, title, ev, rows, stats, window.IntMapData);
  const bands = ds ? rows.map(({ role, band }, index) => ({
    role, index, ...band,
    ...(band.categorical && { drawSpec: { mode: 'categorical', values: Object.keys(band.classification).map(Number).sort((a, b) => a - b) } }),
  })) : [];
  const observedBand = bands.find(band => band.role === 'observation');
  if (ds) {
    h += '<div style="font-size:11px;margin-top:4px;">' + esc(L('Raster dataset ', 'ラスタのデータセット ')) +
      '<code>' + esc(ds.id) + '</code> · ' + esc(bands.map(band => band.index + ' ' + band.name).join(' · ')) + '</div>';
  } else h += '<div>' + esc(L('The raster dataset could not be registered.', 'ラスタのデータセットを登録できませんでした。')) + '</div>';
  const partial = partialCoverage || searchInterrupted || !ds;
  return R(true, h, { meta: {
    code: partial ? 'PARTIAL' : 'OK', category: partial ? 'data' : 'ok', partial, retryable: false, semanticTarget: nameOf,
    produced: ds ? ['explanation', 'gis.dataset'] : ['explanation'], userGoalSatisfied: !partial,
    imageChange: {
      kind, basis: ev.basis, params: ev.params, quality: ev.quality, stats,
      scenes: ev.scenes.map(s => ({ role: s.role, id: s.id, datetime: s.datetime })),
      dataset: ds ? ds.id : null, bands, bounds: lat.bounds,
      ...(partialCoverage && observedBand ? { coverageMap: { capability: 'map.drawDataset', dataset: ds.id, band: observedBand.index, spec: observedBand.drawSpec } } : {}),
    },
  } });
}

/* geo.similar の signal:'embedding'。入力の区画の取り方は OSM 版と同じ（planCells）。 */
export async function similarEmbeddingRun(a, ref, within, cands, K, { signal } = {}) {
  const { esc, L } = K;
  const { findSimilarEmbedding } = await import('./geo-similar.js');
  const io = await getIO();
  const bad = (msg, code, retryable) => R(false, warn(esc(msg)), { meta: { code, category: 'data', retryable: !!retryable, produced: [], userGoalSatisfied: false } });
  const stopped = () => bad(L('Satellite analysis was stopped.', '衛星画像の分析を停止しました。'), 'CANCELLED', false);
  if (signal?.aborted) return stopped();
  if (!io) return bad(L('The raster engine could not be loaded.', 'ラスタ処理の部品を読み込めませんでした。'), 'UNAVAILABLE', true);
  const year = Number.isInteger(+a.year) && +a.year > 0 ? +a.year : 2024;
  const r = await findSimilarEmbedding({ query: { lat: ref.lat, lng: ref.lng, name: ref.name || a.place, sideKm: a.sideKm }, within, candidates: cands, cellKm: a.cellKm, maxCells: a.maxCells, k: a.k }, (boxes) => io.regionEmbeddings(boxes, year, { signal }));
  if (signal?.aborted) return stopped();
  const nameOf = ref.name || a.place || (ref.lat.toFixed(3) + ', ' + ref.lng.toFixed(3));
  if (!r.ok) {
    const why = r.code === 'QUERY_UNREAD' ? L('The satellite embedding could not be read for the reference region (' + ((r.failed && r.failed[0] && r.failed[0].reason) || 'no answer') + '), so nothing can be said (this is not "no similar region").', '基準の地域の衛星埋め込みを読めず（' + ((r.failed && r.failed[0] && r.failed[0].reason) || '応答なし') + '）、何も言えません（「似た地域が無い」ではありません）。')
      : L('Fewer than 3 candidate regions could be read (' + ((r.coverage && r.coverage.measured) || 0) + ' of ' + ((r.coverage && r.coverage.requested) || 0) + '), too few to compare against.', '読めた候補地域が 3 つ未満（' + ((r.coverage && r.coverage.measured) || 0) + '／' + ((r.coverage && r.coverage.requested) || 0) + '）で、比べられません。');
    return bad(why, r.code, r.code !== 'POOL_TOO_SMALL');
  }
  const cv = r.coverage;
  let h = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(L('Regions that resemble ', '似た地域: ') + nameOf + L(' (satellite embedding, ' + year + ')', '（衛星埋め込み・' + year + ' 年）')) + '</div>';
  h += '<div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">' + esc(L('Square of ' + cv.sideKm.toFixed(1) + ' km per region · ' + cv.measured + ' of ' + cv.total + ' candidates read' + (cv.truncated ? ' (the rest were not scanned)' : '') + (r.failed.length ? ' · ' + r.failed.length + ' not readable' : ''), '1 地域 = 1 辺 ' + cv.sideKm.toFixed(1) + ' km の正方形・候補 ' + cv.total + ' のうち ' + cv.measured + ' を読み取り' + (cv.truncated ? '（残りは走査していません）' : '') + (r.failed.length ? '・' + r.failed.length + ' 件は読めず' : ''))) + '</div>';
  h += '<table style="width:100%;font-size:12px;border-collapse:collapse;">';
  r.results.forEach((x, i) => { h += '<tr style="border-top:1px solid var(--border,#3333);"><td style="padding:3px 4px;">' + (i + 1) + '</td><td style="padding:3px 4px;">' + (x.cell.name ? esc(x.cell.name) + ' ' : '') + '<span style="color:var(--text-muted)">' + x.cell.lat.toFixed(3) + ', ' + x.cell.lng.toFixed(3) + '</span></td><td style="padding:3px 4px;white-space:nowrap">' + x.score.toFixed(3) + '</td><td style="padding:3px 4px;color:var(--text-muted)">' + esc(L('valid pixels ', '有効画素 ') + Math.round(x.validCoverage * 100) + '%') + '</td></tr>'; });
  h += '</table>';
  h += '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + esc(L('Score = cosine similarity of the mean 64-dimensional AlphaEarth embedding of each square (candidates: median ' + r.poolMedian.toFixed(3) + ', min ' + r.poolMin.toFixed(3) + ', max ' + r.poolMax.toFixed(3) + '; read a score against that spread). The dimensions are not human-readable quantities, so unlike the OpenStreetMap version this cannot say WHICH features are alike. Similarity describes the satellite signature, not a shared role, history or risk. Data: AlphaEarth Foundations Satellite Embedding, produced by Google and Google DeepMind (CC BY 4.0).', 'スコア = 各正方形の 64 次元 AlphaEarth 埋め込みの平均どうしの cosine 類似度（候補の中央値 ' + r.poolMedian.toFixed(3) + '・最小 ' + r.poolMin.toFixed(3) + '・最大 ' + r.poolMax.toFixed(3) + '。この広がりに照らして読んでください）。次元は人が読める量ではないため、OpenStreetMap 版と違い「何が似ているか」は言えません。類似は衛星から見た特徴の記述で、同じ役割・歴史・リスクの証明ではありません。出典: AlphaEarth Foundations Satellite Embedding（Google と Google DeepMind 作成・CC BY 4.0）。')) + '</div>';
  return R(true, h, { meta: { code: 'OK', category: 'ok', retryable: false, semanticTarget: nameOf, produced: ['explanation'], userGoalSatisfied: true, geoSimilar: { signal: 'embedding', year, coverage: cv, failed: r.failed.length, top: r.results.slice(0, 5).map((x) => ({ lat: x.cell.lat, lng: x.cell.lng, name: x.cell.name || null, score: +x.score.toFixed(3) })) } } });
}
