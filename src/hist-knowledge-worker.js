import { unknownGround } from '../js/hist-knowledge-hatch.js';

self.onmessage = async ({ data: { polities, units, options } }) => {
  try {
    const dated = options?.evidence?.length ? await import('../js/historical-surface-geometry.js').catch(() => null) : null;
    const result = (dated?.unknownGroundWithEvidence || unknownGround)(polities, units, options);
    delete result.measure.cells;
    if (result.datedMeasure) delete result.datedMeasure.cells;
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
