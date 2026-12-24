import test from 'node:test';
import assert from 'node:assert/strict';
import { accountSessions } from '../server/sessions.js';
import { selectAccount, tabAccount } from '../client/src/api.js';

test('separate 30-day cookies, account selection, rotation and expiry', async () => {
  const rows = new Map(),
    jar = new Map();
  const req = () => ({
    headers: { cookie: [...jar].map(([name, value]) => name + '=' + value).join('; ') },
  });
  const res = {
    cookie(name, sid, opts) {
      assert.equal(opts.maxAge, 2592000000);
      assert.equal(opts.httpOnly, true);
      assert.equal(opts.sameSite, 'strict');
      jar.set(name, sid);
    },
    clearCookie(name) {
      jar.delete(name);
    },
  };
  const sessions = {
    find({ _id, until }) {
      return {
        toArray: async () =>
          [...rows.values()].filter((s) => _id.$in.includes(s._id) && s.until > until.$gt),
      };
    },
    async findOne({ _id, until }) {
      const row = rows.get(_id);
      return row?.until > until.$gt ? row : null;
    },
    async insertOne(row) {
      rows.set(row._id, row);
    },
    async deleteOne({ _id }) {
      rows.delete(_id);
    },
  };
  const { issue, auth, list } = accountSessions(sessions);
  const closed = [];
  for (const id of ['101', '202']) await issue(req(), res, id, (s) => closed.push(s));
  const first = await auth(req(), '101'),
    second = await auth(req(), '202');
  assert.equal(first.user, '101');
  assert.equal(second.user, '202');
  assert.ok(first.until - Date.now() > 2591990000);
  assert.equal((await list(req())).length, 2);
  await assert.rejects(auth(req(), '303'), { status: 401 });
  await assert.rejects(auth(req()), { status: 401 });
  await issue(req(), res, '101', (s) => closed.push(s));
  assert.deepEqual(closed, [first._id]);
  assert.equal((await auth(req(), '202'))._id, second._id);
  rows.get(second._id).until = new Date(0);
  await assert.rejects(auth(req(), '202'), { status: 401 });
  assert.equal((await list(req())).length, 1);
  jar.set('mychat_202', jar.get('mychat_101'));
  await assert.rejects(auth(req(), '202'), { status: 401 });
});
test('tab storage only holds the selected id', () => {
  const tab = new Map();
  globalThis.sessionStorage = {
    setItem: (k, v) => tab.set(k, v),
    getItem: (k) => tab.get(k),
    removeItem: (k) => tab.delete(k),
  };
  selectAccount('101');
  assert.equal(tabAccount(), '101');
  selectAccount(null);
  assert.equal(tab.size, 0);
  delete globalThis.sessionStorage;
});
