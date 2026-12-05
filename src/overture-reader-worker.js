import { makeGisOverture } from '../js/gis-overture.js';

const reader = makeGisOverture();
const active = new Map();

self.addEventListener('message', async ({ data }) => {
  const { id, plan, options, stream, cancel, collect, ack, error } = data;
  if (cancel) { active.get(id)?.ctl.abort(); return; }
  if (ack) { active.get(id)?.acknowledge?.(error); return; }
  const ctl = new AbortController();
  const job = { ctl, acknowledge: null };
  active.set(id, job);
  const sendBatch = batch => new Promise((resolve, reject) => {
    ctl.signal.throwIfAborted();
    const abort = () => reject(ctl.signal.reason);
    job.acknowledge = failure => {
      job.acknowledge = null;
      ctl.signal.removeEventListener('abort', abort);
      if (failure) reject(new Error(failure));
      else resolve();
    };
    ctl.signal.addEventListener('abort', abort, { once: true });
    try { self.postMessage({ id, batch }); }
    catch (failure) { job.acknowledge(String(failure?.message || failure)); }
  });
  try {
    const result = await reader.readPlan(plan, options, {
      signal: ctl.signal, onBatch: stream ? sendBatch : null, collect,
    });
    self.postMessage({ id, result });
  } catch (failure) {
    self.postMessage({ id, result: { ok: false, why: ctl.signal.aborted ? 'cancelled' : 'read-failed',
      detail: { message: String(failure?.message || failure) } } });
  } finally {
    active.delete(id);
  }
});
