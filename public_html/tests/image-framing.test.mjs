import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
const window = {};
vm.runInNewContext(readFileSync(new URL('../js/image-framing.js', import.meta.url), 'utf8'), { window });
const { geometry } = window.MeowImageFraming;

test('portrait artwork can move from its top to bottom without leaving a gap', () => {
    const top = geometry(200, 800, 200, 200, { y: 100 }), bottom = geometry(200, 800, 200, 200, { y: -100 });
    assert.equal(top.width, 200); assert.equal(top.height, 800); assert.equal(top.x, 0);
    assert.equal((200 - top.height) / 2 + top.y, 0);
    assert.equal((200 - bottom.height) / 2 + bottom.y, 200 - bottom.height);
});
test('landscape artwork pans independently and zoom adjusts the usable travel', () => {
    const regular = geometry(800, 200, 200, 200, { x: -100 });
    const zoomed = geometry(800, 200, 200, 200, { x: -100, scale: 2 });
    assert.equal(regular.x, -300); assert.equal(regular.rangeY, 0);
    assert.equal(zoomed.x, -700); assert.equal(zoomed.rangeY, 100);
});
test('contain framing aligns inside spare space and respects the original aspect ratio', () => {
    const g = geometry(800, 200, 200, 200, { fit: 'contain', y: 100 });
    assert.equal(g.width, 200); assert.equal(g.height, 50); assert.equal(g.y, 75);
    assert.equal(g.width / g.height, 4);
});
test('frame overlays can be nudged at 100 percent without moving the layout footprint', () => {
    const g = geometry(144, 144, 144, 144, { fit: 'contain', x: 100, y: -100 }, true);
    assert.equal(g.width, 144); assert.equal(g.height, 144); assert.equal(g.x, 36); assert.equal(g.y, -36);
});
test('out-of-range offsets clamp to the image edges; unmeasurable frames wait', () => {
    const g = geometry(200, 800, 200, 200, { y: 999 });
    assert.equal(g.y, g.rangeY); assert.equal(geometry(0, 800, 200, 200), null);
    assert.equal(geometry(200, 800, 0, 200), null); assert.equal(geometry(Infinity, 200, 200, 200), null);
});
