/* AUTO-GENERATED MIRROR — DO NOT EDIT.
   Source of truth: js/atlas-claim-evidence.js.  Regenerate with:  node scripts/sync-atlas-job-core.mjs
   (scripts/static-checks.mjs fails the build if this copy drifts.) */
import { claimQualification, compareQuantity, documentBlocks, observeDocumentExcerpt } from './atlas-evidence.js';
import { makeGisUnits } from './gis-units.js';

const units = makeGisUnits({ publish: false });
const textOf = (text) => String(text ?? '').normalize('NFKC').replace(/[−﹣]/gu, '-').replace(/\s+/gu, ' ').trim();
const numeral = /[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/gu;
const eastAsianScale = { 十: 10, 百: 100, 千: 1000, 万: 1e4, 億: 1e8, 兆: 1e12 };
const englishScale = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const unitWords = [
  [/^(?:(milli|centi|kilo|micro)?met(?:er|re)s?)\b/iu, (m) => ({ milli: 'mm', centi: 'cm', kilo: 'km', micro: 'μm' })[m[1]?.toLowerCase()] || 'm'],
  [/^(?:(ミリ|センチ|キロ|マイクロ)?メートル)/u, (m) => ({ ミリ: 'mm', センチ: 'cm', キロ: 'km', マイクロ: 'μm' })[m[1]] || 'm'],
  [/^(?:metric tons?|tonnes?)\b|^トン/iu, () => 't'],
  [/^percent(?:age points?)?\b|^パーセント/iu, (m) => /points?/iu.test(m[0]) ? 'percentage-point' : '%'],
  [/^平方(キロ)?メートル/u, (m) => m[1] ? 'km2' : 'm2'],
  [/^(?:square (kilo)?met(?:er|re)s?)\b/iu, (m) => m[1] ? 'km2' : 'm2'],
];

function readUnit(text) {
  const prefix = text.match(/^\s*/u)[0].length;
  const suffix = text.slice(prefix);
  for (const [pattern, unit] of unitWords) {
    const match = suffix.match(pattern);
    if (match) return { unit: unit(match), length: prefix + match[0].length };
  }
  const symbol = suffix.match(/^(?:%|‰|°[CF]?|[\p{Script=Latin}µμ]+(?:\^-?\d+|\d)?)(?:[*/·][\p{Script=Latin}µμ]+(?:\^-?\d+|\d)?)*(?![\p{Script=Latin}\d])/u)?.[0];
  return symbol && units.parse(symbol) ? { unit: symbol, length: prefix + symbol.length } : { unit: '', length: 0 };
}

const operatorAliases = { '≤': '<=', '≥': '>=', '≈': '~', 'about': '~', 'approximately': '~',
  'less than': '<', 'more than': '>', 'at most': '<=', 'at least': '>=' };
const operatorBefore = /(?:([<>]=?|[≤≥≈~±])|\b(about|approximately|less than|more than|at most|at least))\s*$/iu;
const operatorAfter = /^(未満|超(?:えない)?|以下|以上)/u;
const japaneseOperators = { 未満: '<', 超: '>', 超えない: '<=', 以下: '<=', 以上: '>=' };
const numberValue = (raw) => Number(raw.replace(/,/gu, ''));

/* Read periods before reading quantities. Unqualified four-digit numbers remain values. */
const yearOrDate = /\d{4}(?:-\d{2}(?:-\d{2})?)?/u.source;
const periodPattern = new RegExp(/(?:\b(?:in|on|during|for|as of|since|until|from|between)\s+)(DATE)(?:\s*(?:[–—]|-(?=\d{4})|to\b|through\b|and\b)\s*(DATE))?(?![\p{L}\p{N}]|[.,]\d)|(?<!\d)(DATE)年(?:\s*(?:から|〜|~|–|—)\s*(DATE)年)?(?:における|時点(?:の|で)?|に|の|、)?|^(DATE)(?=\s*[,：:])|\(\s*(DATE)(?:\s*[/–—]\s*(DATE))?\s*\)/u.source.replaceAll('DATE', yearOrDate), 'giu');
function periodsIn(text) {
  return [...text.matchAll(periodPattern)].map((m) => {
    const [, start, end, jpStart, jpEnd, bare, bracketStart, bracketEnd] = m;
    const finish = end || jpEnd || bracketEnd;
    const relation = /^(?:as of|since|until|from)\b/iu.exec(m[0])?.[0].toLowerCase();
    const opens = text[m.index - 1] === '(' && /^\s*\)/u.test(text.slice(m.index + m[0].length));
    return { index: opens ? m.index - 1 : m.index,
      end: m.index + m[0].length + (opens ? /^\s*\)/u.exec(text.slice(m.index + m[0].length))[0].length : 0),
      period: [finish ? '' : relation, start || jpStart || bare || bracketStart, finish].filter(Boolean).join('/') };
  });
}

function claimReadings(statement) {
  const text = textOf(statement);
  const periods = periodsIn(text);
  const readings = [];
  for (const m of text.matchAll(numeral)) {
    const index = m.index;
    if (periods.some((p) => index >= p.index && index < p.end) || index < (readings.at(-1)?.end ?? 0)) continue;
    // Digits embedded in identifiers, e.g. PM2.5 or CO2, are part of the metric.
    if (/\p{Script=Latin}$/u.test(text.slice(0, index))) continue;
    const prefix = text.slice(0, index);
    const before = prefix.match(operatorBefore);
    let end = index + m[0].length, value = numberValue(m[0]), base = Math.abs(value);
    let small = 0, large = 0;
    while (Object.hasOwn(eastAsianScale, text[end] ?? '')) {
      const factor = eastAsianScale[text[end++]];
      if (factor < 1e4) small += base * factor;
      else { large += (small + base) * factor; small = 0; }
      const next = text.slice(end).match(/^(\d[\d,]*(?:\.\d+)?)/u);
      base = next ? numberValue(next[1]) : 0;
      if (next) end += next[0].length;
    }
    if (end > index + m[0].length) value = Math.sign(value || 1) * (small + large + base);
    const scale = text.slice(end).match(/^\s+(hundred|thousand|million|billion|trillion)\b/iu);
    if (scale) { value *= englishScale[scale[1].toLowerCase()]; end += scale[0].length; }
    const { unit, length } = readUnit(text.slice(end));
    end += length;
    const after = text.slice(end).match(operatorAfter);
    if (after) end += after[0].length;
    const rawOp = (before?.[1] ?? before?.[2] ?? '').toLowerCase();
    const operator = (after && japaneseOperators[after[0]]) || operatorAliases[rawOp] || rawOp || '=';
    const negated = /\b(?:not|never|rather than|instead of)\s*$/iu.test(prefix)
      || /^\s*(?:ではな[いく]|ではありません|でなく)/u.test(text.slice(end));
    readings.push({ index: before?.index ?? index, end, value, unit, operator, negated });
  }
  return { text, periods, readings };
}

const unitSpelling = (unit) => {
  const text = textOf(unit);
  const read = readUnit(text);
  return read.length === text.length ? read.unit : text;
};
const sameNumber = (a, b) => Number.isFinite(a) && Number.isFinite(b)
  && Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));

function compareReadings(claim, fact, { difference = false } = {}) {
  const target = unitSpelling(claim.unit), original = unitSpelling(fact.unit);
  if (target !== original && (!target || !original)) return { unknown: ['unit'], mismatch: [], matches: false };
  const value = target === original ? fact.value : units.convert(fact.value, original, target, { difference });
  if (!Number.isFinite(value)) return { unknown: ['unit'], mismatch: [], matches: false };
  return compareQuantity({ ...claim, unit: target }, { ...fact, value, unit: target }, target === original ? undefined : sameNumber);
}

/** Convert only compatible quantities, including exact matches for source-defined units. */
export function observedValueInUnit(value, from, to) {
  const source = unitSpelling(from), target = unitSpelling(to);
  if (!source || !target || !Number.isFinite(value)) return undefined;
  if (source === target) return value;
  const converted = units.convert(value, source, target);
  return Number.isFinite(converted) ? converted : undefined;
}

/** A result binding may be a number or a scalar quantity string, with an optional separately observed unit. */
function scalarReading(value, unit = '') {
  if (Number.isFinite(value)) return { value, unit, operator: '=' };
  if (typeof value !== 'string') return null;
  const { text, periods, readings } = claimReadings(value);
  const [q] = readings;
  if (periods.length || readings.length !== 1 || q.index !== 0 || q.end !== text.length) return null;
  if (unit && q.unit && !['identical', 'convertible'].includes(units.compare(unitSpelling(q.unit), unitSpelling(unit)).verdict)) return null;
  return { value: q.value, unit: q.unit || unit, operator: q.operator };
}

const directionWords = /\b(?:increas(?:e[ds]?|ing)|rose|ris(?:e|ing)|grew|decreas(?:e[ds]?|ing)|fell|declin(?:e[ds]?|ing)|drop(?:ped|s)?)\b|増加|増え|上昇|減少|減っ|低下|下落/giu;
const down = /^(?:decreas|fell|declin|drop)|減少|減っ|低下|下落/iu;
const readingDirection = (word) => down.test(word) ? 'down' : 'up';
export const claimDirections = (text) => [...textOf(text).matchAll(directionWords)].map(([word]) => readingDirection(word));
function frame(statement) {
  const { text, periods, readings } = claimReadings(statement);
  const firstMeasured = readings.find((reading) => reading.unit);
  // Keep bare numbers ahead of the first measured value in the identity text.
  // An identifier such as "Berth 4" must not turn two berths into rival readings.
  const quantities = readings.filter((q) => q.unit || q.operator !== '=' || !firstMeasured || q.index >= firstMeasured.index);
  let label = '', end = 0;
  for (const part of [...periods, ...quantities].sort((a, b) => a.index - b.index)) {
    label += text.slice(end, part.index) + (part.period ? (periods.length > 1 ? ' <period> ' : ' ') : ' <value> ');
    end = part.end;
  }
  const directions = [];
  label = (label + text.slice(end)).replace(directionWords, (word, offset, context) => {
    const before = context.slice(0, offset), after = context.slice(offset + word.length);
    if (!/^\s*(?:(?:by|to|from)\s+)?<value>/iu.test(after) && !/<value>\s*(?:も)?\s*$/u.test(before)) return word;
    directions.push(readingDirection(word));
    return ' <change> ';
  })
    .replace(/<change>\s+by\s+(?=<value>)/giu, '<change> ')
    .replace(/\s*(?:でした|です|であった)(?=[。！？.!?]*$)/u, '')
    .replace(/^[,\s]+|[,.\s!?。！？]+$/gu, '').toLowerCase().replace(/’/gu, "'").replace(/\s+/gu, ' ')
    .replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]) (?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '');
  return { label, periods: periods.map((p) => p.period).join('|'), directions, readings: quantities,
    question: /[?？]\s*$/u.test(text) };
}

function assess(claim, actual) {
  if (claim.label !== actual.label || claim.readings.length !== actual.readings.length) return null;
  if (claim.question || actual.question || claimQualification(claim.label) || claimQualification(actual.label)) return { status: 'insufficient', reason: 'qualification' };
  if (claim.periods !== actual.periods) return { status: 'insufficient', reason: 'period' };
  if (claim.directions.join() !== actual.directions.join()) return { status: 'contradicted', reason: 'direction' };
  if (claim.readings.some((q) => q.negated) || actual.readings.some((q) => q.negated)) return { status: 'insufficient', reason: 'qualification' };
  for (const [i, q] of claim.readings.entries()) {
    const observed = actual.readings[i];
    const difference = claim.directions.length > 0 && !/\bto\s+<value>/u.test(claim.label);
    const compare = compareReadings(q, observed, { difference });
    if (compare.unknown.length) return { status: 'insufficient', reason: compare.unknown[0] };
    if (!compare.matches && (q.operator !== '=' || observed.operator !== '=')) {
      const convert = unitSpelling(q.unit) === unitSpelling(observed.unit) ? observed.value
        : units.convert(observed.value, unitSpelling(observed.unit), unitSpelling(q.unit), { difference });
      const below = (a, b) => ['<', '<=', '='].includes(a.operator) && ['>', '>=', '='].includes(b.operator)
        && (a.value < b.value || (a.value === b.value && (a.operator === '<' || b.operator === '>')));
      return below(q, { ...observed, value: convert }) || below({ ...observed, value: convert }, q)
        ? { status: 'contradicted', reason: 'operator' } : { status: 'insufficient', reason: 'qualification' };
    }
    if (!compare.matches) return { status: 'contradicted', reason: compare.mismatch[0] === 'value' ? 'quantity' : compare.mismatch[0] };
  }
  return { status: 'supported' };
}

const sentences = /[^。!?！？\r\n]*?(?:[。!?！？]+|\.(?=\s+\p{Lu})|$)/gu;

/** Return original display offsets, including clauses with independently named subjects. */
export function visibleClaimSpans(body) {
  const spans = [];
  const add = (text, offset) => {
    const trimmed = text.trim();
    if (trimmed) spans.push({ text: trimmed, start: offset + text.indexOf(trimmed), end: offset + text.indexOf(trimmed) + trimmed.length });
  };
  for (const sentence of body.matchAll(sentences)) {
    const value = sentence[0];
    add(value, sentence.index);
    const first = claimReadings(value).readings.find((reading) => reading.unit);
    const context = first ? value.slice(0, first.index) : value;
    if (claimQualification(context) || /\b(?:unless|if|whether|not the case that|not true that)\b/iu.test(context)) continue;
    const boundaries = [...value.matchAll(/\s*[,;、；]\s*(?:(?:and|but|while|whereas)\s+|一方[、 ]*)?|\s+(?:and|but|while|whereas)\s+/giu)];
    // Only an independently measurable statement on each side makes a clause boundary.
    const breaks = boundaries.filter((m) => {
      const left = claimReadings(value.slice(0, m.index)).readings.some((q) => q.unit);
      const right = claimReadings(value.slice(m.index + m[0].length)).readings.some((q) => q.unit);
      return left && right && !(/\d[,、]\d/u.test(value.slice(m.index - 1, m.index + 2)));
    });
    let start = 0;
    for (const m of breaks) { add(value.slice(start, m.index), sentence.index + start); start = m.index + m[0].length; }
    if (start) add(value.slice(start), sentence.index + start);
  }
  if (!spans.some((span) => span.text === body.trim())) add(body, 0);
  return spans;
}
function* statements(block) {
  for (const m of block.text.matchAll(sentences)) {
    const text = m[0].trim();
    if (!text) continue;
    const start = block.start + m.index + m[0].indexOf(text);
    yield { text, location: { paragraph: block.paragraph, start, end: start + text.length } };
  }
}

function tableCells(block) {
  if (!block.text.includes('|')) return [];
  const row = block.text.replace(/^\s*\||\|\s*$/gu, '');
  return [...row.matchAll(/[^|]*(?:\||$)/gu)].filter((cell) => cell[0]).map((cell) => ({
    text: cell[0].replace(/\|$/u, '').trim(),
    start: block.start + block.text.indexOf(row) + cell.index + (cell[0].match(/^\s*/u)?.[0].length || 0),
  }));
}

const tableHeader = (cells) => cells.length >= 2 && cells.every(({ text }) => text && !scalarReading(text));

/* The text reader emits pipes between HTML cells. A rectangular grid with a
   named header row can attach a unit and period without borrowing a neighboring value. */
function* tableStatements(blocks, from, to, claim) {
  const header = tableCells(blocks[from]);
  if (!tableHeader(header)) return;
  const first = tableCells(blocks[from + 1]).every(({ text }) => /^:?-{3,}:?$/u.test(text)) ? from + 2 : from + 1;
  const periodColumn = header.findIndex(({ text }) => /^(?:calendar year|year|period|年|期間)$/iu.test(text));
  const key = (text) => textOf(text).toLowerCase();
  const label = key(claim.label).replace(/(?:\s+(?:is|are|was|were)|は)?\s*<value>$/u, '').trim();
  for (let i = first; i < to; i++) {
    const block = blocks[i], row = tableCells(block);
    if (row.length !== header.length || !row[0].text || scalarReading(row[0].text) || key(row[0].text) === key(header[0].text)) continue;
    const period = row[periodColumn]?.text || '';
    if (period && !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u.test(period)) continue;
    for (let j = 1; j < row.length; j++) {
      if (j === periodColumn || claim.readings.length !== 1 || claim.directions.length) continue;
      const match = header[j].text.match(/^(.+?)\s*\(([^()]+)\)$/u);
      const concept = match && units.parse(unitSpelling(match[2])) ? match[1] : header[j].text;
      const headingUnit = concept === match?.[1] ? match[2] : '';
      const quantity = scalarReading(row[j].text, headingUnit);
      if (!quantity) continue;
      const geography = row[0].text;
      const labels = [geography + ' ' + concept, geography + "'s " + concept, geography + 'の' + concept,
        ...['of', 'at', 'for'].flatMap((word) => [concept + ' ' + word + ' ' + geography, 'the ' + concept + ' ' + word + ' ' + geography])];
      if (!labels.some((candidate) => key(candidate) === label)) continue;
      yield { text: block.text, location: { paragraph: block.paragraph, row: i - first + 1, column: j + 1,
        headerParagraph: blocks[from].paragraph, start: row[j].start, end: row[j].start + row[j].text.length },
      actual: { label: claim.label, periods: period, directions: [], readings: [quantity] }, geography, concept };
    }
  }
}

function* passages(blocks, claim) {
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!block.text.includes('|')) { yield* statements(block); continue; }
    let end = i + 1;
    const width = tableCells(block).length;
    while (end < blocks.length && /^\r?\n[ \t]*$/u.test(blocks[end].separator)) {
      const next = tableCells(blocks[end]);
      const separator = end === i + 1 && next.every(({ text }) => /^:?-{3,}:?$/u.test(text));
      if (next.length !== width || (!separator && tableHeader(next))) break;
      end++;
    }
    if (end > i + 1) yield* tableStatements(blocks, i, end, claim);
    i = end - 1;
  }
}

function passageContext(blocks, location) {
  const i = blocks.findIndex((block) => block.paragraph === location.paragraph);
  const block = blocks[i];
  const before = blocks.slice(0, i);
  const headings = [];
  for (const entry of before) {
    if (!/^h[1-6]$/u.test(entry.kind || '')) continue;
    while (headings.length && headings.at(-1).kind >= entry.kind) headings.pop();
    headings.push(entry);
  }
  const reset = /^(?:#+\s*)?(?:observations?|observed results|(?:field|actual|observed) (?:measurements?|data|results)|survey results|実測(?:値|結果)|観測(?:値|結果))(?:[.:：。]|\s*$)/iu;
  const preceding = [];
  for (let n = before.length - 1; n >= 0; n--) {
    const entry = before[n];
    if (reset.test(entry.text) || /^h[1-6]$/u.test(entry.kind || '')) break;
    if (claimQualification(entry.text)) { preceding.push(entry); break; }
  }
  const following = blocks[i + 1];
  const note = following && /^(?:[*†‡]+|(?:note|footnote)\b\s*[:：]|注(?:記)?\s*[:：]|※)/iu.test(following.text) ? following : null;
  const tableNotes = block.table ? blocks.filter((entry) => entry.table === block.table && ['caption', 'note'].includes(entry.kind)) : [];
  const header = location.headerParagraph && blocks.find((entry) => entry.paragraph === location.headerParagraph);
  const context = [...new Set([before.at(-1), ...headings, ...preceding, ...tableNotes, header, block, following].filter(Boolean))]
    .sort((a, b) => a.paragraph - b.paragraph).map(({ paragraph, text, start, kind }) => ({ paragraph, text, start, kind }));
  const restrictions = [block, header, ...headings, ...preceding, ...tableNotes, note];
  return { context, qualification: restrictions.map((entry) => entry?.kind === 'quotation' ? 'attributed-or-unconfirmed' : claimQualification(entry?.text)).find(Boolean) };
}

const scopeKey = (text) => textOf(text).toLowerCase();
const measurementGrammarEn = new Set([
  'a', 'an', 'the', 'of', 'at', 'for', 'is', 'are', 'was', 'were', 'has', 'had', 'stood', 'amounted',
  'to', 'measured', 'recorded', 'reported', 'registered',
]);
const measurementGrammarJp = new Set([
  'の', 'は', 'が', 'で', 'に', 'と', 'なり', 'なった', 'なる', 'となり', 'ま', 'した', 'ます', 'ました', 'だ', 'ある', 'あり',
]);
const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' });

/** The explicit subject and metric remain intact when a single measurement is reordered. */
function measuredLabel(label, subjects, concepts) {
  for (const subject of subjects) for (const concept of concepts) {
    if (!subject || !concept) continue;
    const sentence = label.replace('<value>', ' ');
    const from = sentence.indexOf(subject), term = sentence.indexOf(concept);
    if (from < 0 || term < 0 || (from < term ? from + subject.length > term : term + concept.length > from)) continue;
    const spans = [[from, subject], [term, concept]].sort(([a], [b]) => a - b);
    // Do not treat a subject or indicator embedded in a Latin word as a match.
    if (spans.some(([start, value]) => (/^[\p{Script=Latin}\d]/u.test(value) && /[\p{Script=Latin}\d]$/u.test(sentence.slice(0, start)))
      || (/[\p{Script=Latin}\d]$/u.test(value) && /^[\p{Script=Latin}\d]/u.test(sentence.slice(start + value.length))))) continue;
    const [first, second] = spans;
    const remainder = [sentence.slice(0, first[0]), sentence.slice(first[0] + first[1].length, second[0]), sentence.slice(second[0] + second[1].length)].join(' ');
    if ([...wordSegments.segment(remainder)].every(({ segment, isWordLike }) =>
      !isWordLike || measurementGrammarEn.has(segment) || measurementGrammarJp.has(segment))) return true;
  }
  return false;
}

export function namesScope(text, geography) {
  const source = scopeKey(text), name = scopeKey(geography);
  if (!name) return true;
  for (let start = source.indexOf(name); start >= 0; start = source.indexOf(name, start + name.length)) {
    const before = source[start - 1] || '', after = source[start + name.length] || '';
    if (!/[\p{L}\p{N}]/u.test(before) && (!/[\p{L}\p{N}]/u.test(after) || (
      /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]$/u.test(name) && /^[のはでにがをとも]/u.test(after)))) return true;
  }
  return false;
}

export function compareScalarClaim(statement, value, unit) {
  const result = scalarReading(value, unit);
  if (!result) return undefined;
  const claim = frame(statement);
  if (claim.readings.length !== 1) return { status: 'insufficient', reason: 'quantity' };
  return assess(claim, { ...claim, readings: [result] });
}

/** Bind support to a specific passage of the publisher's held body. Unreadable claims remain leads. */
export function compareDocumentClaim(statement, held, { excerpt, geography, period, observation = observeDocumentExcerpt(held, excerpt) } = {}) {
  const body = typeof held === 'string' ? held : held?.text;
  if (!observation || !body) return { status: 'insufficient', reason: 'document' };
  const range = observation.range;
  if (excerpt !== undefined && !observation.paragraph) return { status: 'insufficient',
    reason: !observation.matched && range?.complete === false ? 'document-incomplete' : 'excerpt', ...(range && { range }) };
  const claim = frame(statement);
  if (period && textOf(period) !== claim.periods) return { status: 'insufficient', reason: 'period' };
  const tokens = claim.label.match(/<(?:value|period|change)>|[\p{L}\p{N}\p{M}]+/gu) || [];
  const generic = /^(?:<\w+>|it|this|that|the|value|number|figure|recorded|was|is|were|are)$/u;
  const anchors = tokens.filter((word) => !generic.test(word)).join('');
  if (!anchors || /^(?:これ|それ|この値は|その値は|値は)$/u.test(anchors)) return { status: 'insufficient', reason: 'subject' };
  let supported, insufficient;
  const blocks = [...documentBlocks(held)];
  for (const { text, location, actual = frame(text), geography: rowSubject, concept } of passages(blocks, claim)) {
    if (geography && (rowSubject ? scopeKey(rowSubject) !== scopeKey(geography) : !namesScope(text, geography))) continue;
    let result = assess(claim, actual);
    if (!result) continue;
    const context = passageContext(blocks, location);
    if (context.qualification) result = { status: 'insufficient', reason: 'qualification' };
    const receipt = { ...result, text, location, geography: rowSubject || geography, concept, version: observation.version, source: observation.source,
      period: actual.periods || undefined, scope: actual.label, directions: actual.directions,
      quantities: actual.readings.map(({ value, unit, operator }) => ({ value, unit, operator })),
      ...context, ...(range && { range }) };
    if (result.status === 'contradicted') return receipt;
    const inExcerpt = !observation.paragraph || (observation.paragraph === location.paragraph
      && (observation.start == null || (observation.start < location.end && observation.end > location.start)));
    if (result.status === 'supported' && inExcerpt) supported ??= receipt;
    if (result.status === 'insufficient') insufficient ??= receipt;
  }
  return supported || insufficient || { status: 'insufficient',
    reason: range?.complete === false ? 'document-incomplete' : 'subject-or-metric', ...(range && { range }) };
}

export function compareCapabilityClaim(statement, fact, dimensions) {
  if (fact?.capability === 'read_step' && fact.line) {
    return compareDocumentClaim(statement, { text: fact.context, sourceVersion: fact.version }, { ...dimensions, excerpt: fact.line });
  }
  // A bare quoted value can attest what the reader received. It carries no assertion about the value's meaning.
  if (fact?.capability === 'read_step' && fact.literal && statement === fact.value && !dimensions?.geography && !dimensions?.period) {
    return { status: 'supported', scope: 'received-range', version: fact.version, range: fact.range, location: fact.literal };
  }
  return compareObservedClaim(statement, fact, dimensions);
}

/** Verify structured facts against a receipt resolved from an actual result or source.
    Prose is a separate interpretation and can be compared with compareCapabilityClaim. */
export function compareObservedFact(assertion, observed) {
  if (!assertion || !observed) return { status: 'insufficient', reason: 'observation' };
  const locator = new Set(['sourceVersion', 'dataset', 'row', 'column', 'subjectId', 'objectId']);
  const fields = ['geography', 'concept', 'seriesId', 'period', 'basis', 'adjustment', 'definition', 'scope', 'modality',
    'relation', 'comparisonSet', 'version', ...locator];
  for (const field of fields) {
    const normalize = field === 'version' || locator.has(field) ? (value) => String(value ?? '') : scopeKey;
    const expected = normalize(assertion[field]), actual = normalize(observed[field]);
    if (locator.has(field) && !expected) continue;
    if ((['geography', 'concept', 'seriesId'].includes(field) || expected || actual) && (!expected || !actual)) {
      return { status: 'insufficient', reason: field };
    }
    if (expected !== actual) return { status: 'contradicted', reason: field };
  }
  const stated = scalarReading(assertion.value, assertion.unit), actual = scalarReading(observed.value, observed.unit);
  if (!stated || !actual) {
    if (assertion.value == null || observed.value == null) return { status: 'insufficient', reason: 'value' };
    return assertion.value === observed.value && scopeKey(assertion.operator) === scopeKey(observed.operator)
      ? { status: 'supported' } : { status: 'contradicted', reason: 'value' };
  }
  if (!stated.unit || !actual.unit) return { status: 'insufficient', reason: 'unit' };
  const comparison = compareReadings({ ...stated, operator: assertion.operator || stated.operator },
    { ...actual, operator: observed.operator || actual.operator });
  if (comparison.unknown.length) return { status: 'insufficient', reason: comparison.unknown[0] };
  return comparison.matches ? { status: 'supported' } : { status: 'contradicted', reason: comparison.mismatch[0] };
}

/** A measured value with an observed subject, indicator and period is one claim frame. */
export function compareObservedClaim(statement, fact, { geography, period: claimedPeriod } = {}) {
  const scalar = scalarReading(fact?.value, fact?.unit);
  const actual = scalar && { ...scalar, operator: fact.operator || scalar.operator };
  const subject = scopeKey(fact?.geography), metric = scopeKey(fact?.concept);
  const definition = scopeKey(fact?.definition), scope = scopeKey(fact?.scope);
  const concept = [scope, definition, metric].filter(Boolean).join(' ');
  if (!subject || !concept || !fact?.seriesId) return { status: 'insufficient', reason: 'subject-or-metric' };
  if (geography && ![subject, ...(fact.geographyLabels || []).map(scopeKey)].includes(scopeKey(geography))) return { status: 'insufficient', reason: 'subject' };
  const claim = frame(statement);
  if (claim.question || claimQualification(statement) || (fact.modality && fact.modality !== 'observed')) return { status: 'insufficient', reason: 'qualification' };
  let period = textOf(fact.period);
  // Dataset receipts express full calendar days as exact UTC endpoints.
  const days = /^(\d{4}-\d{2}-\d{2})T00:00:00Z\/(\d{4}-\d{2}-\d{2})T23:59:59\.999Z$/u.exec(period);
  if (days) period = days[1] === days[2] ? days[1] : days[1] + '/' + days[2];
  if (claimedPeriod && textOf(claimedPeriod) !== period) return { status: 'insufficient', reason: 'period' };
  const names = [subject, ...(fact.geographyLabels || []).map(scopeKey)];
  const subjects = fact.datasetScope ? names.flatMap((name) => ['dataset ' + name, 'dataset "' + name + '"', 'データセット「' + name + '」']) : names;
  const concepts = [metric, ...(fact.conceptLabels || []).map(scopeKey)].map((label) => [scope, definition, label].filter(Boolean).join(' '));
  const labels = subjects.flatMap((name) => concepts.flatMap((term) => [
    name + ' ' + term, name + "'s " + term, name + 'の' + term,
    ...['of', 'at', 'for'].flatMap((relation) => [term + ' ' + relation + ' ' + name, 'the ' + term + ' ' + relation + ' ' + name]),
  ]));
  if (!actual) {
    if (claim.periods !== period) return { status: 'insufficient', reason: 'period' };
    if (typeof fact.value !== 'string' && typeof fact.value !== 'boolean') return { status: 'insufficient', reason: 'value' };
    if (fact.relation && subjects.some((name) => [name + ' ' + concept, name + ' is ' + concept, name + ' was ' + concept]
      .some((base) => claim.label === base + ' ' + scopeKey(fact.value)))) {
      return { status: 'supported', period, scope: claim.label, state: fact.value };
    }
    for (const label of labels) {
      if (!claim.label.startsWith(label)) continue;
      const stated = /^(?:\s+(?:is|are|was|were)\s+|は|[:：]\s*)(.+)$/u.exec(claim.label.slice(label.length))?.[1];
      if (!stated || /^(?:not|never|neither)\b|(?:ではな(?:い|く)|ではありません|でない)$/u.test(stated)) continue;
      if (stated === scopeKey(fact.value)) return { status: 'supported', period, scope: claim.label, state: fact.value };
      if (/^[\p{L}\p{M}]+$/u.test(stated) && /^[\p{L}\p{M}]+$/u.test(String(fact.value))) return { status: 'contradicted', reason: 'state' };
    }
    return { status: 'insufficient', reason: 'state' };
  }
  if (!actual.unit) return { status: 'insufficient', reason: 'unit' };
  if (claim.readings.length !== 1 || claim.directions.length) return { status: 'insufficient', reason: 'quantity' };
  // Explicit, source-specific units such as "rows" need no conversion.
  const reading = claim.readings[0];
  const unitSuffix = '<value> ' + scopeKey(actual.unit);
  const literal = textOf(actual.unit);
  const tail = textOf(statement).slice(reading.end).trimStart();
  const exactUnit = tail.startsWith(literal) && !/^[\p{L}\p{N}]/u.test(tail.slice(literal.length));
  if (!reading.unit && (claim.label.endsWith(unitSuffix) && exactUnit || actual.unit === '1')) {
    reading.unit = actual.unit;
    if (claim.label.endsWith(unitSuffix)) claim.label = claim.label.slice(0, -unitSuffix.length) + '<value>';
  }
  const statementLabel = claim.label.replace(/,\s*(?=<value>|$)/gu, ' ').replace(/\s+/gu, ' ').trim();
  const label = statementLabel.replace(/(?:\s+(?:is|are|was|were|stood at|amounted to|measured|was measured at|was recorded at)|は|が)\s*<value>$/u, '')
    .replace(/\s*<value>$/u, '').trim();
  if (!labels.includes(label) && !measuredLabel(statementLabel, subjects, concepts)) return { status: 'insufficient', reason: 'subject-or-metric' };
  // A measurement from one period supplies no reading for another period.
  if (claim.periods !== period) return { status: 'insufficient', reason: 'period' };
  return { ...assess(claim, { label: claim.label, periods: period, directions: [], readings: [actual] }), period,
    scope: claim.label, quantities: [actual] };
}
