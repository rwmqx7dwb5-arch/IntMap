import assert from 'node:assert/strict';
import test from 'node:test';
import { webEvidence } from '../js/atlas-web-evidence.js';
import { webBrowseDoor } from '../js/web-browse.js';

const HOST = { DB: { auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) } } };
const parent = { turn: 'research', reader: 'research' };
const specialist = { turn: 'research', reader: 'research~specialist', worker: true };
const reviewer = { turn: 'research', reader: 'research~reviewer', worker: true };
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

async function withTransport(t, transport) {
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const response = await transport(url, JSON.parse(body));
    return { status: 200, json: async () => response };
  });
  const before = globalThis.window;
  globalThis.window = { SUPABASE_URL: 'https://edge.example', SUPABASE_ANON_KEY: 'test' };
  const door = webBrowseDoor(HOST);
  door.reset();
  webEvidence.clear();
  t.after(() => { globalThis.window = before; });
  return door;
}

const page = (url, body, end, marker = body.length) => ({
  ok: true, state: { url, cookies: {} },
  page: { title: 'Monthly bulletin', text: body.slice(0, end), textTruncated: end < body.length ? marker : undefined },
});

test('parallel reads of different sizes share one extension and keep each received window', async (t) => {
  const sent = [];
  const started = deferred(), release = deferred();
  const source = 'https://publisher.example/bulletin';
  const contents = 'The reserve capacity was 45 MW.\n' + 'Detail '.repeat(1300) + '\nAppendix: tested at 52 degrees.';
  const door = await withTransport(t, async (_url, args) => {
    const end = args.textChars || 6000;
    sent.push(end);
    if (sent.length === 1) { started.resolve(); await release.promise; }
    return page(source, contents, end);
  });

  const read = (textChars, reader) => door.browse({ action: 'open', url: source, textChars }, null, reader);
  const overview = read(500, parent);
  await started.promise;
  const technical = read(12000, specialist);
  const secondView = read(2600, reviewer);
  release.resolve();
  const [brief, full, medium] = await Promise.all([overview, technical, secondView]);

  assert.equal(brief.page.text.length, 500);
  assert.equal(full.page.text.length, contents.length);
  assert.ok(full.page.text.endsWith('Appendix: tested at 52 degrees.'));
  assert.equal(medium.page.text.length, 2600);
  assert.deepEqual(sent, [500, 12000]);
  assert.notEqual(brief.evidence.id, full.evidence.id, 'separate upstream retrievals retain separate versions');
  assert.equal(medium.evidence.id, full.evidence.id, 'projections of one retrieval share a version');
  assert.deepEqual(brief.evidence.range, {
    requested: { start: 0, end: 500 }, received: { start: 0, end: 500 }, totalChars: contents.length,
    sourceVersion: brief.evidence.id, complete: false,
  });
  assert.equal(full.evidence.range.complete, true);
  assert.equal(medium.evidence.range.complete, false);
  assert.equal(medium.page.textTruncated, contents.length);
  assert.equal(webEvidence.documentForReader(source, parent).text, brief.page.text);
  assert.equal(webEvidence.documentForReader(full.evidence.id, parent), null, 'child received the full version');
  assert.equal(webEvidence.documentForReader(full.evidence.id, reviewer).text, medium.page.text);
  assert.equal(webEvidence.documentForReader(source, specialist).text, full.page.text);

  const held = webEvidence.read(brief.evidence.id, 24000, parent);
  assert.equal(held.truncated, true, 'a numeric source truncation remains visible on re-read');
  assert.equal(held.range.totalChars, contents.length);
  assert.equal(held.range.received.end, 500);
  const reread = webEvidence.read(full.evidence.id, 1100, parent);
  assert.equal(reread.truncated, true);
  assert.equal(webEvidence.documentForReader(full.evidence.id, parent).text, contents.slice(0, 1100));
  assert.equal(webEvidence.documentForReader(source, parent), null, 'a URL alone no longer identifies the observed version');
});

test('shared rendering preserves its screenshot shape and records unknown upstream text length', async (t) => {
  const source = 'https://reports.example/panels';
  const sent = [];
  const contents = 'A plotted series.\n'.repeat(740);
  const door = await withTransport(t, async (url, args) => {
    assert.match(url, /tier=render$/);
    sent.push(args);
    const response = page(source, contents, args.textChars, true);
    if (args.screenshot) response.screenshot = { width: 30, height: 40 };
    return response;
  });
  const render = (textChars, screenshot, reader) => door.render({ url: source, textChars, screenshot }, null, reader);
  const [large, small, picture] = await Promise.all([render(2000, false, parent), render(700, false, specialist), render(700, true, reviewer)]);
  assert.equal(sent.length, 2);
  assert.equal(large.page.text.length, 2000);
  assert.equal(small.page.text.length, 700);
  assert.equal(small.evidence.id, large.evidence.id);
  assert.equal(large.evidence.range.totalChars, null);
  assert.equal(small.page.textTruncated, true);
  assert.equal(large.screenshot, undefined);
  assert.ok(picture.screenshot);
  assert.notEqual(picture.evidence.id, large.evidence.id);
});

test('an earlier pending fetch cannot replace a newer explicit refresh in the cache', async (t) => {
  const source = 'https://archive.example/monthly';
  const sent = [];
  const started = deferred(), release = deferred();
  const old = 'Earlier version\n' + 'detail '.repeat(180);
  const updated = 'Updated version\n' + 'revised '.repeat(180);
  const door = await withTransport(t, async (_url, args) => {
    sent.push(args.textChars);
    if (sent.length === 1) {
      started.resolve();
      await release.promise;
      return page(source, old, args.textChars);
    }
    return page(source, updated, args.textChars);
  });
  const request = (textChars, refresh, reader) => door.browse({ action: 'open', url: source, textChars, refresh }, null, reader);
  const slow = request(5000, false, specialist);
  await started.promise;
  const fresh = await request(500, true, parent);
  release.resolve();
  const first = await slow;
  const subsequent = await request(500, false, reviewer);
  assert.deepEqual(sent, [5000, 500]);
  assert.equal(first.page.text, old);
  assert.equal(subsequent.page.text, updated.slice(0, 500));
  assert.equal(subsequent.evidence.id, fresh.evidence.id);
  assert.notEqual(subsequent.evidence.id, first.evidence.id);
  assert.equal(webEvidence.read(first.evidence.id).text, old);
});


test('a stateful read has a private observation without replacing the shared page', async (t) => {
  const source = 'https://reports.example/current';
  const sent = [];
  const contents = 'Introduction\n' + 'Results. '.repeat(210);
  const door = await withTransport(t, async (_url, args) => {
    sent.push(args);
    const reply = page(source, contents, args.textChars);
    reply.state.cookies = { session: 'position-specific' };
    return reply;
  });
  const abridged = await door.browse({ action: 'open', url: source, textChars: 500 }, null, specialist);
  const expanded = await door.browse({ action: 'read', textChars: 3000 }, null, specialist);
  const shared = await door.browse({ action: 'open', url: source, textChars: 500 }, null, reviewer);

  assert.deepEqual(sent.map((r) => [r.action, r.textChars]), [['open', 500], ['read', 3000]]);
  assert.equal(shared.evidence.id, abridged.evidence.id);
  assert.notEqual(expanded.evidence.id, shared.evidence.id);
  assert.equal(expanded.evidence.range.complete, true);
  const observed = webEvidence.documentForReader(expanded.evidence.id, specialist);
  assert.equal(observed.text, contents);
  assert.equal(observed.range.received.end, contents.length);
  assert.equal(webEvidence.read(expanded.evidence.id, 24000, specialist).text, contents);
  assert.equal(webEvidence.read(expanded.evidence.id, 24000, reviewer), null);
  assert.equal(webEvidence.documentForReader(expanded.evidence.id, parent), null);
  assert.equal(webEvidence.documentForTurn(expanded.evidence.id, parent.turn), null);
  assert.equal(webEvidence.lookup(expanded.evidence.id), null);
  assert.deepEqual(webEvidence.turnSources(parent.turn).map((r) => r.sourceVersion), [shared.evidence.id]);
  assert.deepEqual(webEvidence.checkpoint(parent.turn).map((r) => r.id), [shared.evidence.id]);
  assert.equal(JSON.stringify(observed).includes('position-specific'), false);
});
