import test from 'node:test';
import assert from 'node:assert/strict';
import { makeViewCapture } from '../js/atlas-view-capture.js';

test('Atlas allocates the model-sized buffer first and keeps the share capture at screen density', async t => {
  const originals = Object.fromEntries(['window', 'document', 'html2canvas'].map(name =>
    [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => {
    for (const [name, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  const cases = [
    { source: [3840, 2160], box: [1920, 1080], vision: [1280, 720], share: [3840, 2160] },
    { source: [1350, 2640], box: [450, 932], vision: [618, 1280], share: [1350, 2796] },
    { source: [512, 384], box: [512, 384], vision: [512, 384], share: [512, 384] },
  ];
  for (const { source, box, vision, share } of cases) {
    const draws = [];
    const encoded = [];
    const renderer = { width: source[0], height: source[1], kind: 'renderer' };
    const container = { clientWidth: box[0], clientHeight: box[1] };
    const canvas = () => ({
      getContext() {
        return { drawImage: original => draws.push({ from: original.kind, dims: [this.width, this.height] }) };
      },
      toDataURL() { encoded.push([this.width, this.height]); return 'data:image/jpeg;base64,AAAA'; },
    });
    globalThis.window = { devicePixelRatio: source[0] / box[0] };
    globalThis.document = { createElement: canvas, getElementById: id => id === 'map-container' ? container : null };
    globalThis.html2canvas = async (_container, { scale }) => ({
      width: Math.round(box[0] * scale), height: Math.round(box[1] * scale), kind: 'overlay',
    });
    const engine = { hasRenderer: () => true, render: {
      canvas: () => renderer, onNextFrame: (_ms, read) => read(true), drawn: () => ({ observable: false }),
    } };
    const capture = makeViewCapture({ GE: () => engine, L: text => text, esc: text => text, snapshot: () => null });
    const map = await capture.captureFrame({ include: 'map' });
    assert.equal(map.ok, true);
    assert.deepEqual(draws.splice(0), [{ from: 'renderer', dims: vision }]);
    assert.deepEqual(encoded.splice(0), [vision]);
    const screen = await capture.captureFrame({ include: 'screen' });
    assert.equal(screen.facts.overlays, 'composited');
    assert.deepEqual(draws.splice(0), [{ from: 'renderer', dims: vision }, { from: 'overlay', dims: vision }]);
    assert.deepEqual(encoded.splice(0), [vision]);
    const full = await capture.captureCanvas({ GE: () => engine, include: 'map' });
    assert.deepEqual([full.canvas.width, full.canvas.height], share);
  }
});
