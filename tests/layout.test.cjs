const { test } = require('node:test'),
  assert = require('node:assert/strict');
const postcss = require('../client/node_modules/postcss');
const style = postcss.parse(require('node:fs').readFileSync('public/theme.css', 'utf8'));
function rule(width, height, selector, property) {
  let value;
  style.walkRules((r) => {
    if (!r.selectors.includes(selector)) return;
    if (r.parent.type === 'atrule') {
      const query = r.parent.params;
      for (const [, bound, dimension, num] of query.matchAll(/(min|max)-(width|height):\s*(\d+)px/g)) {
        const pixels = dimension === 'height' ? height : width;
        if (bound === 'min' ? pixels < Number(num) : pixels > Number(num)) return;
      }
    }
    r.walkDecls(property, (d) => (value = d.value));
  });
  return value;
}
for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1366, 768],
]) {
  test('CSS breakpoint rules for ' + width + ' × ' + height, () => {
    const css = (q, p) => rule(width, height, q, p);
    if (width < 761) {
      assert.equal(css('.shell', 'display'), 'flex');
      assert.equal(css('.selected aside', 'display'), 'none');
      assert.equal(css('.back', 'display'), 'flex');
      assert.equal(css('.login', 'flex-direction'), 'column');
    } else {
      assert.equal(css('.shell', 'display'), 'grid');
      assert.equal(css('.tablet', 'display'), width < 1025 ? 'flex' : 'none');
    }
    assert.equal(css('.app', 'height'), '100dvh');
  });
}
