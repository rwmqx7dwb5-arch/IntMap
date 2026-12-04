import assert from 'node:assert/strict';
import test from 'node:test';
import { IntMapSafe } from '../js/safe-html-module.js';

const { markup, isMarkup } = IntMapSafe;

test('the module and classic readers use the same encoder and recognize its markup', () => {
  assert.equal(IntMapSafe, globalThis.IntMapSafe);
  assert.ok(globalThis.IntMapSafe.isMarkup(markup`<p>Shared</p>`));
});

test('slicing a rendered fragment keeps its markup and escaping', () => {
  const whole = markup`<header>Heading</header><p>${'R&D <phase 2>'}</p>`;
  const part = whole.slice(String(whole).indexOf('<p>'));
  assert.ok(isMarkup(part));
  assert.equal(String(markup`<article>${part}</article>`), '<article><p>R&amp;D &lt;phase 2&gt;</p></article>');
});

test('replacing a part preserves markup and escapes text supplied by the replacement', () => {
  const whole = markup`<p>before <em>label</em> after</p>`;
  const kept = whole.replace(/<em>label<\/em>/, (match, offset) => markup`<b>${whole.slice(offset, offset + match.length)}</b>`);
  assert.ok(isMarkup(kept));
  assert.equal(String(kept), '<p>before <b><em>label</em></b> after</p>');
  const text = whole.replace(/<em>label<\/em>/, () => '<b>text & label</b>');
  assert.equal(String(text), '<p>before &lt;b&gt;text &amp; label&lt;/b&gt; after</p>');
  assert.equal(JSON.stringify({ html: kept }), JSON.stringify({ html: String(kept) }));
});

test('tag and comment boundaries survive parts splitting', () => {
  const source = markup`A<span title="two > one">B</span><!-- <em>note</em> -->C`;
  const parts = markup.parts(source);
  assert.deepEqual(parts.filter((_, index) => index % 2), [
    '<span title="two > one">', '</span>', '<!-- <em>note</em> -->',
  ]);
  assert.equal(parts.join(''), String(source));
});
