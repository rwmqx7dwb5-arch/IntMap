import { makeGisOverture } from '../js/gis-overture.js';

const reader = makeGisOverture();
const active = new Map();

self.addEventListener('message', async ({ data }) => {
  const { id, plan, options, stream, cancel } = data;
  if (cancel) { active.get(id)?.abort(); return; }
  const ctl = new AbortController();
  active.set(id, ctl);
  try {
    const result = await reader.readPlan(plan, options, {
      signal: ctl.signal, onBatch: stream ? batch => self.postMessage({ id, batch }) : null,
    });
    if (!ctl.signal.aborted) self.postMessage({ id, result });
  } catch (error) {
    if (!ctl.signal.aborted) self.postMessage({ id, result: { ok: false, why: 'read-failed', detail: { message: String(error?.message || error) } } });
  } finally {
    active.delete(id);
  }
});
