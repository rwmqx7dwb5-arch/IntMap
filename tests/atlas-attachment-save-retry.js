import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

export async function routeRecoveryFixture(context, origin) {
  await context.route(origin + '/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (!/^\/(?:js|supabase\/functions\/_shared)\/[\w/-]+\.js$/.test(path)) return route.fulfill({ status: 404 });
    const body = await readFile(new URL('..' + path, import.meta.url));
    return route.fulfill({ contentType: 'text/javascript', body });
  });
}

export async function checkAttachmentSaveRetry(page) {
  const written = await page.evaluate(async () => {
    const {ATL_FILE} = await import('/js/atlas-attach.js');
    const {ATTACH_LOG} = await import('/js/atlas-attach-log.js');
    const {saveAttachmentRefs} = await import('/js/atlas-reply-recovery.js');
    const put = IDBObjectStore.prototype.put;
    const modified = 123456;
    const rec = (name, title) => ATL_FILE.read(new File([`<svg xmlns="http://www.w3.org/2000/svg"><title>${title}</title></svg>`],
      name, {type:'image/svg+xml', lastModified:modified}));
    const metadata = await rec('field-notes.svg', 'field notes');
    const original = await rec('samples.svg', 'sample values');
    const unaffected = await rec('legend.svg', 'legend');
    const checkpoint = records => ATTACH_LOG.checkpoint(ATTACH_LOG.remember(1, [], records));

    let writes = 0, refuseAt;
    IDBObjectStore.prototype.put = function(...args) {
      if (this.name==='records' && ++writes===refuseAt) throw new DOMException('storage quota', 'QuotaExceededError');
      return put.apply(this,args);
    };
    async function exercise(records, failure, requests) {
      const snapshot = checkpoint(records);
      const start = writes;
      refuseAt = start + failure;
      const first = await Promise.all(Array.from({length:requests}, () => saveAttachmentRefs(snapshot)));
      const retryStart = writes;
      const retry = await Promise.all(Array.from({length:requests}, () => saveAttachmentRefs(snapshot)));
      const cachedStart = writes;
      await saveAttachmentRefs(snapshot);
      return {
        first:first[0], retry:retry[0], firstWrites:retryStart-start, retryWrites:cachedStart-retryStart,
        cachedWrites:writes-cachedStart,
        shared:first.every(saved=>JSON.stringify(saved)===JSON.stringify(first[0])) &&
          retry.every(saved=>JSON.stringify(saved)===JSON.stringify(retry[0])),
      };
    }
    try {
      const missingMetadata = await exercise([metadata, unaffected], 1, 1);
      const missingOriginal = await exercise([original], 2, 2);
      const partial = missingOriginal.first.rows[0];
      const complete = missingOriginal.retry.rows[0];
      sessionStorage.setItem('metadata-retry-attachments',JSON.stringify(missingMetadata.retry));
      sessionStorage.setItem('complete-attachments', JSON.stringify(missingOriginal.retry));
      sessionStorage.setItem('partial-attachments', JSON.stringify(missingOriginal.first));
      sessionStorage.setItem('mixed-attachments', JSON.stringify({
        ...missingOriginal.retry, rows:[partial, complete && {...complete,id:complete.id+1}].filter(Boolean),
      }));
      const legacy = await saveAttachmentRefs(ATTACH_LOG.checkpoint(ATTACH_LOG.remember(2, ['data:image/png;base64,AA=='], [])));
      sessionStorage.setItem('metadata-only-attachments',JSON.stringify(legacy));
      return {
        missingMetadata:{firstRows:missingMetadata.first.rows.length, retryRows:missingMetadata.retry.rows.length,
          firstWrites:missingMetadata.firstWrites, retryWrites:missingMetadata.retryWrites, cachedWrites:missingMetadata.cachedWrites,
          keptNeighbor:missingMetadata.first.rows[0]?.ref?.id===missingMetadata.retry.rows[1]?.ref?.id &&
            missingMetadata.first.rows[0]?.original?.id===missingMetadata.retry.rows[1]?.original?.id},
        missingOriginal:{firstRows:missingOriginal.first.rows.length, retryRows:missingOriginal.retry.rows.length,
          firstWrites:missingOriginal.firstWrites, retryWrites:missingOriginal.retryWrites, cachedWrites:missingOriginal.cachedWrites,
          shared:missingOriginal.shared, originallyMissing:!partial?.original, foundOnRetry:!!complete?.original,
          keptMetadata:partial?.ref?.id===complete?.ref?.id},
      };
    } finally {
      IDBObjectStore.prototype.put = put;
    }
  });
  expect(written).toEqual({
    missingMetadata:{firstRows:1, retryRows:2, firstWrites:3, retryWrites:2, cachedWrites:0, keptNeighbor:true},
    missingOriginal:{firstRows:1, retryRows:1, firstWrites:2, retryWrites:1, cachedWrites:0,
      shared:true, originallyMissing:true, foundOnRetry:true, keptMetadata:true},
  });

  await page.reload();
  const recovered = await page.evaluate(async () => {
    const {restoreAttachmentRefs,saveAttachmentRefs} = await import('/js/atlas-reply-recovery.js');
    const read = name => JSON.parse(sessionStorage.getItem(name));
    const metadataRetry = await restoreAttachmentRefs(read('metadata-retry-attachments'));
    const full = read('complete-attachments');
    const restored = await restoreAttachmentRefs(full);
    const partial = await restoreAttachmentRefs(read('partial-attachments'));
    const mixed = await restoreAttachmentRefs(read('mixed-attachments'));
    const legacy = await restoreAttachmentRefs(read('metadata-only-attachments'));
    const {rec} = restored.rows[0];
    const {originalFile} = rec;
    const restoredSaved = (await saveAttachmentRefs(restored)).rows[0];
    return {
      afterMetadataRetry:await Promise.all(metadataRetry.rows.map(async ({rec})=>[rec.name, rec.text===await rec.originalFile?.text()])),
      source:rec.attachmentSource.modified,
      file:await originalFile?.text(), text:rec.text,
      fileInfo:originalFile && [originalFile.name, originalFile.type, originalFile.lastModified],
      partialText:partial.rows[0].rec.text, partialHasOriginal:!!partial.rows[0].rec.originalFile,
      mixedSharesCompleteVersion:mixed.rows.length===2 && mixed.rows[0].rec===mixed.rows[1].rec && !!mixed.rows[0].rec.originalFile,
      legacyKind:legacy.rows[0].rec.kind, legacyHasOriginal:!!legacy.rows[0].rec.originalFile,
      reused:restoredSaved.ref.id===full.rows[0].ref.id && restoredSaved.original.id===full.rows[0].original.id,
    };
  });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><title>sample values</title></svg>';
  expect(recovered).toEqual({
    afterMetadataRetry:[['field-notes.svg',true],['legend.svg',true]],
    source:123456, file:svg, text:svg, fileInfo:['samples.svg','image/svg+xml',123456],
    partialText:svg, partialHasOriginal:false, mixedSharesCompleteVersion:true,
    legacyKind:'image', legacyHasOriginal:false, reused:true,
  });
}
