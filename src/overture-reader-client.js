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
    if (data?.batch) p?.onBatch?.(data.batch);
    else p?.finish(data?.result);
  });
  return (plan, options, { signal, onBatch } = {}) => {
    if (signal?.aborted) return Promise.resolve({ ok: false, why: 'cancelled' });
    if (failure) return Promise.resolve(failure);
    const id = ++seq;
    return new Promise(resolve => {
      const cancel = () => {
        worker.postMessage({ id, cancel: true });
        finish({ ok: false, why: 'cancelled' });
      };
      const finish = (result) => {
        signal?.removeEventListener('abort', cancel);
        pending.delete(id);
        resolve(result);
      };
      pending.set(id, { finish, onBatch });
      signal?.addEventListener('abort', cancel, { once: true });
      try { worker.postMessage({ id, plan, options, stream: !!onBatch }); }
      catch (_) { finish({ ok: false, why: 'reader-unavailable' }); }
    });
  };
}
