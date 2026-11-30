/* MapLibre evaluates this per feature inside the existing tile buffers. The
   witness can hide one feature for a synchronous frame without reloading tiles. */
const KEY = 'intmap:witness:hidden';
const hidden = ['boolean', ['feature-state', KEY], false];
const OPACITY = { circle: ['circle-opacity', 'circle-stroke-opacity'], line: ['line-opacity'],
  fill: ['fill-opacity'], symbol: ['icon-opacity', 'text-opacity'] };

function guarded(value) {
  return Array.isArray(value) && value[0] === 'case' && value[1]?.[1]?.[1] === KEY;
}

export function witnessPaint(type, property, value) {
  if (!OPACITY[type]?.includes(property) || value === 0 || guarded(value) || (Array.isArray(value) && value.some(guarded))) return value;
  const mask = body => ['case', hidden, 0, body];
  if (Array.isArray(value)) {
    // MapLibre requires zoom at the input of the outer step/interpolate.
    const [op] = value;
    const input = op === 'step' ? 1 : op === 'interpolate' ? 2 : -1;
    if (value[input]?.[0] === 'zoom') {
      const firstOutput = op === 'step' ? 2 : 4;
      return value.map((entry, i) => i >= firstOutput && (i - firstOutput) % 2 === 0 ? mask(entry) : entry);
    }
    if (JSON.stringify(value).includes('["zoom"]')) return value;
  } else if (value != null && typeof value !== 'number') return value;
  return mask(value ?? 1);
}

export function witnessLayer(layer) {
  const properties = OPACITY[layer.type];
  if (!properties) return layer;
  const paint = { ...layer.paint };
  for (const property of properties) paint[property] = witnessPaint(layer.type, property, paint[property]);
  return { ...layer, paint };
}

export function hasWitnessObjectIds(source) {
  return source?.type === 'geojson' && source.promoteId === 'id';
}

export function mapLibreWitnessObjects(map, source, readers, ids) {
  if (!hasWitnessObjectIds(map.getSource(source))) return null;
  const maskable = value => guarded(value) || (Array.isArray(value) && value.some(guarded));
  if (!readers.every(({ id, type }) => OPACITY[type]?.every(property => {
    const value = map.getPaintProperty(id, property);
    return value === 0 || maskable(value);
  }))) return null;
  return new Map(ids.map(id => [id, () => {
    const feature = { source, id };
    map.setFeatureState(feature, { [KEY]: true });
    return () => map.removeFeatureState(feature, KEY);
  }]));
}
