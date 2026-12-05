export function makeOvertureReaderClient() {
  if (typeof Worker !== 'function') return null;
  let worker;
  try { worker = new Worker(new URL('./overture-reader-worker.js', import.meta.url), { type: 'module' }); }
  catch (_) { return null; }
  const pending = new Map();
  let seq = 0;
  let failure = null;
  const broken = () => {
    failure = { ok: false, why: 'reader-unavailable' };
    for (const p of pending.values()) p.finish(failure);
    worker.terminate();
  };
  worker.addEventListener('error', broken);
  worker.addEventListener('messageerror', broken);
  worker.addEventListener('message', ({ data }) => {
    const p = pending.get(data?.id);
    if (!p) return;
    if (!data.batch) { p.finish(data.result); return; }
    const ack = error => {
      if (pending.get(data.id) !== p) return;
      worker.postMessage({ id: data.id, ack: true, error: error ? String(error.message || error) : null });
    };
    Promise.resolve().then(() => p.onBatch(data.batch)).then(() => ack(null), ack).catch(broken);
  });
  return (plan, options, { signal, onBatch, collect = true } = {}) => {
    if (signal?.aborted) return Promise.resolve({ ok: false, why: 'cancelled' });
    if (failure) return Promise.resolve(failure);
    const id = ++seq;
    return new Promise(resolve => {
      const cancel = () => {
        try { worker.postMessage({ id, cancel: true }); }
        catch (_) { finish({ ok: false, why: 'cancelled' }); }
      };
      const finish = (result) => {
        signal?.removeEventListener('abort', cancel);
        pending.delete(id);
        resolve(result);
      };
      pending.set(id, { finish, onBatch });
      signal?.addEventListener('abort', cancel, { once: true });
      try { worker.postMessage({ id, plan, options, stream: !!onBatch, collect }); }
      catch (_) { finish({ ok: false, why: 'reader-unavailable' }); }
    });
  };
}
