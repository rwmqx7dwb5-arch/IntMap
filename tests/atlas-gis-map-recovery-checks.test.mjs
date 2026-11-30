import assert from 'node:assert/strict';
import test from 'node:test';
import { captureReply, restoreReplyGisDrawing } from '../js/atlas-reply-recovery.js';

test('a drawn dataset is retained by the observed version, without a data button or model checkpoint', async () => {
  const section = { childNodes: [], querySelector: () => null, querySelectorAll: () => [] };
  const answer = { querySelector: () => section };
  const records = new Map([['survey', { id: 'survey', version: 'survey-edition-2' }]]);
  const registry = { get: id => records.get(id), versionOf: id => records.get(id)?.version };
  const proposed = { field: 'kind', classes: [{ id: 'a', label: 'A', color: '#225588' }] };
  const result = {
    act: { band: 1, spec: proposed },
    meta: {
      gis: { drawn: true, dataset: 'survey', sid: 'old-renderer-source' },
      datasetsRead: [{ id: 'unused', ok: true, version: 'v1' }, { id: 'survey', ok: true, version: 'survey-edition-2' }],
    },
  };
  const saved = captureReply(answer, registry, [], [result]);
  assert.deepEqual(saved.datasets, [{ id: 'survey', version: 'survey-edition-2' }]);
  assert.deepEqual(saved.gisDraws, [{ id: 'survey', version: 'survey-edition-2', source: 'old-renderer-source', band: 1, spec: proposed }]);
  const draw = (id, options) => {
    assert.equal(id, 'survey');
    assert.deepEqual(options, { band: 1, spec: proposed, fit: false });
    return { ok: true, sid: 'new-renderer-source' };
  };
  assert.equal(await restoreReplyGisDrawing(saved, saved.gisDraws[0], registry, draw), 'new-renderer-source');
  records.set('survey', { id: 'survey', version: 'survey-edition-3' });
  assert.equal(await restoreReplyGisDrawing(saved, saved.gisDraws[0], registry, () => assert.fail('wrong edition drawn')), null);
});
