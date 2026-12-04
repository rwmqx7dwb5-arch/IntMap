// Use the prebuilt PDF.js engine and worker. Bundling PDF.js moved private-field
// helpers into the boot chunk.
export async function withPdfDocument(bytes, options, signal, consume) {
  const [{ default: engineUrl }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist/build/pdf.min.mjs?url'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  const api = await import(/* @vite-ignore */ engineUrl);
  signal?.throwIfAborted();
  api.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = api.getDocument({ data: bytes, isEvalSupported: false, useWasm: false,
    useWorkerFetch: false, disableFontFace: true, stopAtErrors: true, ...options });
  let closing;
  const close = () => (closing ||= task.destroy());
  const abort = () => { void close().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const document = await task.promise;
    signal?.throwIfAborted();
    return await consume(document, api);
  } finally {
    signal?.removeEventListener('abort', abort);
    await close();
  }
}

export function pdfText(bytes, number, signal) {
  return withPdfDocument(bytes, {}, signal, async document => {
    const pages = document.numPages;
    if (number > pages) return { pages, reason: 'page_out_of_range' };
    const page = await document.getPage(number);
    const { items } = await page.getTextContent({ disableNormalization: true });
    signal?.throwIfAborted();
    const text = items.map(item => (item.str || '') + (item.hasEOL ? '\n' : '')).join('');
    return text.trim() ? { text, pages } : { pages, reason: 'no_pdf_text' };
  });
}
