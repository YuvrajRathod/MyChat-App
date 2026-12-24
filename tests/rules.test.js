import test from 'node:test';
import assert from 'node:assert/strict';
import { member, permitted, clean, fileType, rank } from '../server/rules.js';
test('blank and oversize text rejected', () => {
  for (const a of ['', '  ', '\n', null, 'a'.repeat(4001)]) assert.throws(() => clean(a));
  assert.equal(clean(' Hello '), 'Hello');
});
test('only members can access rooms', () => {
  const r = { members: ['a', 'b'] };
  assert.equal(member(r, 'a'), r);
  assert.throws(() => member(r, 'c'));
  assert.throws(() => permitted(r, [{ blocked: ['a'] }]));
});
test('attachment contents checked', () => {
  assert.throws(() => fileType(Buffer.from('<html>')));
  assert.equal(fileType(Buffer.from('%PDF-1.7')), 'application/pdf');
});
test('rank semantic matches', () =>
  assert.equal(
    rank(
      ['tea', 'car'],
      [
        [1, 0],
        [0, 1],
        [1, 0],
      ],
    ),
    'car\n\ntea',
  ));
