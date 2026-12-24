import { randomBytes } from 'node:crypto';
import { check } from './rules.js';

const lifetime = 30 * 24 * 60 * 60 * 1000;
const cookieName = (id) => 'mychat_' + id;
function cookies(req) {
  return [
    ...(req.headers.cookie || '').matchAll(/(?:^|;\s*)(mychat(?:_\d+)?)=([a-f0-9]{64})(?=;|$)/g),
  ].map(([, name, sid]) => ({ name, sid }));
}

export function accountSessions(sessions) {
  async function list(req) {
    const jar = cookies(req);
    if (!jar.length) return [];
    const rows = await sessions
      .find({ _id: { $in: jar.map((c) => c.sid) }, until: { $gt: new Date() } })
      .toArray();
    return rows.filter((row) =>
      jar.some((c) => c.sid === row._id && (c.name === 'mychat' || c.name === cookieName(row.user))),
    );
  }
  async function auth(req, selected) {
    const id = selected ?? req.headers['x-mychat-account'] ?? req.query?.account;
    if (id !== undefined) check(typeof id === 'string' && /^\d+$/.test(id), 'Invalid account', 401);
    const jar = cookies(req);
    const active =
      (id && jar.find((c) => c.name === cookieName(id))) || jar.find((c) => c.name === 'mychat');
    const session = active && (await sessions.findOne({ _id: active.sid, until: { $gt: new Date() } }));
    check(session && (!id || session.user === id), 'Sign in again', 401);
    return { ...session, cookie: active.name };
  }
  async function issue(req, res, id, disconnect) {
    const previous = (await list(req)).filter((s) => s.user === id);
    const sid = randomBytes(32).toString('hex');
    await sessions.insertOne({ _id: sid, user: id, until: new Date(Date.now() + lifetime) });
    for (const row of previous) {
      await sessions.deleteOne({ _id: row._id });
      disconnect(row._id);
      if (cookies(req).some((c) => c.sid === row._id && c.name === 'mychat')) res.clearCookie('mychat');
    }
    res.cookie(cookieName(id), sid, { httpOnly: true, sameSite: 'strict', maxAge: lifetime });
  }
  return { auth, list, issue };
}
