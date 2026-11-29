/* Ask the controlling worker which complete app shell it can serve offline. */
export async function activeShell() {
  try {
    if (!('serviceWorker' in navigator) || typeof caches === 'undefined') return null;
    if (!navigator.serviceWorker.controller) return { ready: false };
    const channel = new MessageChannel();
    return await new Promise((resolve) => {
      const finish = (value) => { clearTimeout(timer); channel.port1.close(); resolve(value); };
      const timer = setTimeout(() => finish(null), 2000);
      channel.port1.onmessage = (event) => finish(event.data);
      try { navigator.serviceWorker.controller.postMessage({ type: 'shell-status' }, [channel.port2]); }
      catch (_) { finish(null); }
    });
  } catch (_) { return null; }
}
