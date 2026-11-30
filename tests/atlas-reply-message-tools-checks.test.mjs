import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMsgTools } from '../js/atlas-msg-tools.js';

test('Reply selects the specific completed, partial or restored answer with a checkpoint', (t) => {
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    if (document) Object.defineProperty(globalThis, 'document', document);
    else delete globalThis.document;
  });
  const createElement = () => ({
    children: [],
    appendChild(child) { this.children.push(child); },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this[name] = value; },
  });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement, createElementNS: createElement } });
  const selected = [];
  const { msgTools } = makeMsgTools({ L: english => english, replyTo: reply => selected.push(reply) });
  function answer(checkpoint) {
    return {
      parentElement: {},
      __atlCheckpoint: checkpoint,
      insertAdjacentElement(_where, toolbar) { this.toolbar = toolbar; },
    };
  }
  const noCheckpoint = answer(null);
  const replies = [answer({ attempt: 5 }), answer({ attempt: 6, unfinished: true }), answer({ attempt: 9 })];
  for (const reply of [noCheckpoint, ...replies]) msgTools(reply, '');
  const replyButton = reply => reply.toolbar.children.find(child => child.className === 'atl-msg-reply');
  assert.equal(replyButton(noCheckpoint), undefined);
  for (const reply of [...replies].reverse()) {
    const button = replyButton(reply);
    assert.ok(button);
    assert.equal(button.type, 'button');
    assert.equal(button.children[0]['aria-hidden'], 'true');
    assert.equal(button.children[1].textContent, 'Reply');
    button.onclick();
  }
  assert.deepEqual(selected, [...replies].reverse());
});
