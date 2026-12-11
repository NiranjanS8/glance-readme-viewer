const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeReading, adjustReading, DEFAULT_READING } = require('../reading-settings');
const position = require('../reading-position');

test('text size visits every 10% step and stops at both limits', () => {
  let state = { ...DEFAULT_READING };
  state = adjustReading(adjustReading(state, 'smaller'), 'smaller');
  assert.equal(state.size, 80);
  assert.equal(adjustReading(state, 'smaller').size, 80);
  const steps = [state.size];
  for (let n = 0; n < 12; n++) { state = adjustReading(state, 'larger'); steps.push(state.size); }
  assert.deepEqual(steps, [80,90,100,110,120,130,140,150,160,170,180,190,200]);
  assert.equal(adjustReading(state, 'larger').size, 200);
  assert.equal(adjustReading(state, 'reset-size').size, 100);
});
test('stored settings validate allowed values and reset without persisting focus', () => {
  assert.deepEqual(normalizeReading(null), DEFAULT_READING);
  assert.deepEqual(normalizeReading({ size: 500, width: 'broken', spacing: 'broken', focus: true }),
    { size: 200, width: 'default', spacing: 'default' });
  for (const width of ['narrow','default','wide','full']) {
    for (const spacing of ['compact','default','relaxed']) {
      assert.deepEqual(normalizeReading({ size: 140, width, spacing }), { size: 140, width, spacing });
    }
  }
  assert.deepEqual(adjustReading({ size: 180, width: 'full', spacing: 'relaxed' }, 'reset'), DEFAULT_READING);
});
function geometry() {
  const pane = { scrollTop: 500, getBoundingClientRect: () => ({ top: 44 }) };
  let documentTop = 470;
  const block = { isConnected: true, parentElement: { closest: () => null },
    getBoundingClientRect: () => ({ top: documentTop - pane.scrollTop + 44,
      bottom: documentTop - pane.scrollTop + 244, height: 200 }) };
  return { pane, block, document: { querySelectorAll: () => [block] }, move: (top) => { documentTop = top; } };
}
test('the same block and offset survive layout changes and later image expansion', () => {
  const g = geometry();
  const anchor = position.capture(g.pane, g.document);
  assert.equal(anchor.element, g.block);
  assert.equal(anchor.offset, -30);
  g.move(900);
  position.restore(g.pane, anchor);
  assert.equal(g.pane.scrollTop, 930);
  g.move(1250); // an image above the anchor loads after the first layout
  position.restore(g.pane, anchor);
  assert.equal(g.pane.scrollTop, 1280);
});
test('top stays at top and a detached document anchor is ignored', () => {
  const g = geometry();
  g.pane.scrollTop = 0;
  const top = position.capture(g.pane, g.document);
  g.pane.scrollTop = 50;
  position.restore(g.pane, top);
  assert.equal(g.pane.scrollTop, 0);
  g.pane.scrollTop = 500;
  const anchor = position.capture(g.pane, g.document);
  g.block.isConnected = false;
  g.move(900);
  position.restore(g.pane, anchor);
  assert.equal(g.pane.scrollTop, 500);
});
