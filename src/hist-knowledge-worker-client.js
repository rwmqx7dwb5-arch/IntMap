export function startHistoricalCoverage(polities, units, fallback, options) {
  let worker;
  try {
    worker = new Worker(new URL('./hist-knowledge-worker.js', import.meta.url), { type: 'module' });
  } catch (_) {
    return { promise: Promise.resolve().then(() => fallback(polities, units, options)), cancel() {} };
  }

  let cancel;
  const promise = new Promise((resolve, reject) => {
    const stop = () => { worker.terminate(); };
    cancel = () => { stop(); resolve(null); };
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = error => {
      error.preventDefault();
      stop();
      Promise.resolve().then(() => fallback(polities, units, options)).then(resolve, reject);
    };
    try { worker.postMessage(options ? { polities, units, options } : { polities, units }); }
    catch (error) { stop(); reject(error); }
  });
  return { promise, cancel };
}
