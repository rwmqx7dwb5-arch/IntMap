import { expect, test } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';
import { BASE, seededStorageState } from './helpers/session-seed.js';

const url = process.env.INTMAP_VERIFY_DISCOVERY_URL || BASE + '/';
test.use({ storageState: seededStorageState() });

test('discovery uses the existing line ID and the operation changes its colour without changing its geometry', async ({ page, context }) => {
  test.setTimeout(90_000);
  const origin = new URL(url).origin;
  await installHermeticRouting(context, [new URL(url).hostname]);
  await context.addInitScript(({ origin, session }) => {
    if (location.origin !== origin) return;
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(session));
  }, { origin, session: {
    access_token: 'hermetic.test.token', refresh_token: 'hermetic-test-refresh', token_type: 'bearer',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: '00000000-0000-4000-8000-00000000c17e', aud: 'authenticated', role: 'authenticated',
      email: 'atlas-discovery@example.invalid', app_metadata: { provider: 'google' }, user_metadata: {} },
  } });

  const question = 'Make the stroke you just drew blue.';
  let found;
  const tool = (call_id, name, args) => ({ type: 'function_call', call_id, name, arguments: JSON.stringify(args) });
  await context.route('**/functions/v1/ai-proxy', async route => {
    const body = route.request().postDataJSON() || {};
    let reply = { turn: 'final', final_text: 'The line is blue.', answer_mode: 'text' };
    const output = [];
    if (body.task === 'atlas_turn') {
      const results = (body.input || []).filter(item => item.type === 'function_call_output');
      const discovery = results.find(item => item.call_id === 'lookup-stroke');
      if (!discovery) {
        output.push(tool('lookup-stroke', 'find_capability', { query: question }));
      } else if (!results.some(item => item.call_id === 'colour-stroke')) {
        found = JSON.parse(discovery.output);
        const id = found.objectContext?.targets?.[0]?.id;
        if (found.matches?.[0]?.id === 'map.object' && id) {
          output.push(tool('colour-stroke', 'run_capability', { id: found.matches[0].id, args: { op: 'set', id, color: 'blue' } }));
        }
      }
      if (output.length) reply = { turn: 'continuing', final_text: '', answer_mode: 'text' };
    }
    if (body.task === 'atlas_verify') reply = { met: [{ need: 'Recolour the existing line', how: 'The object result reports the change.' }], unmet: [] };
    await route.fulfill({ json: { text: JSON.stringify(reply), used: 1, limit: 100, charged: true,
      output, meta: { protocol: 2 } } });
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.IntMapAtlas?.ensure === 'function');
  const before = await page.evaluate(async () => {
    await window.IntMapAtlas.ensure();
    const result = await window.IntMapConsole.dispatch({ type: 'drawLine', label: 'Site transect',
      points: [[-0.3, 51.6], [-0.2, 51.7], [-0.15, 51.72]], color: '#ff0000' });
    return window.IntMapObjects.getObj(result.objectIds[0]);
  });
  expect(before.shape.endpoints).toHaveLength(2);
  const shapeOnMap = () => page.evaluate(() => {
    const source = window.__imap.getSource('nlq-line-src');
    const data = source?._data || source?.serialize().data;
    const line = data?.features?.find(feature => feature.geometry.type === 'LineString');
    return line?.geometry.coordinates || null;
  });
  const beforeGeometry = await shapeOnMap();
  expect(beforeGeometry).toEqual([[-0.3, 51.6], [-0.2, 51.7], [-0.15, 51.72]]);
  await page.evaluate(q => window.IntMapConsole.run(q), question);
  expect(found.objectContext.targets).toEqual(expect.arrayContaining([expect.objectContaining({ id: before.id, kind: 'line' })]));
  expect(found.matches[0]).toMatchObject({ id: 'map.object', position: 1, rank: 1 });
  expect(found.semantic).toHaveProperty('state');

  const after = await page.evaluate(id => window.IntMapObjects.getObj(id), before.id);
  expect(after.id).toBe(before.id);
  expect(after.shape.endpoints).toEqual(before.shape.endpoints);
  expect(after.shape.bounds).toEqual(before.shape.bounds);
  expect(after.color).toBe('#0000ff');
  expect(await shapeOnMap()).toEqual(beforeGeometry);
});
