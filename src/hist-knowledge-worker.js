import { unknownGround } from '../js/hist-knowledge-hatch.js';

self.onmessage = ({ data: { polities, units, options } }) => {
  try {
    const result = unknownGround(polities, units, options);
    delete result.measure.cells;
    if (result.datedMeasure) delete result.datedMeasure.cells;
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
