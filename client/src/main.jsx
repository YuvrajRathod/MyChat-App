import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { io } from 'socket.io-client';
import Icon from './icons';
import { api, selectAccount, tabAccount, modelText, sandbox, media, uid, label, upload } from './api';
import { useCall } from './calls';

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return {};
  }
})();
const logo = window.brand || '/logo.png';
const emojis = [
  '👍',
  '❤️',
  '😂',
  '😮',
  '😢',
  '🙏',
  '😊',
  '🔥',
  '🎉',
  '👋',
  '💙',
  '✨',
  '✅',
  '☕',
  '🚀',
  '🙌',
];
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const date = (t) =>
  new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const day = (t) => (date(t) === date(Date.now()) ? 'Today' : date(t));
function Button({ icon, title, onClick, active, disabled }) {
  return (
    <button
      className={'icon ' + (active ? 'active' : '')}
      type="button"
      disabled={disabled}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
function Avatar({ name, online, group }) {
  return (
    <span className={'avatar c' + (name.charCodeAt(0) % 5)}>
      {group ? (
        <Icon name="Group" />
      ) : (
        name
          .split(' ')
          .map((x) => x[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      )}
      {online && <i />}
    </span>
  );
}
function Modal({ title, close, children }) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="modal" role="dialog" aria-label={title} aria-modal="true">
        <div className="row">
          <h2>{title}</h2>
          <Button title="Close" icon="Close" onClick={close} />
        </div>
        {children}
      </section>
    </div>
  );
}
function Media({ file: f, transcribe }) {
  const src = media(f);
  return (
    <div className="file">
      {f.type.startsWith('image') ? (
        <a href={src} target="_blank" rel="noreferrer">
          <img src={src} alt={f.name} />
        </a>
      ) : f.type.startsWith('audio') ? (
        <>
          <audio controls src={src} />
          {transcribe && <button onClick={transcribe}>Transcribe</button>}
        </>
      ) : (
        <details>
          <summary>PDF preview</summary>
          <iframe title={f.name} src={src} />
        </details>
      )}
      <a download={f.name} href={src}>
        <Icon name="Download" size={16} />
        {f.name} · {Math.ceil(f.size / 1024)} KB
      </a>
    </div>
  );
}
function App() {
  const [dark, toggle] = useState(storage.theme === 'dark'),
    [config, configure] = useState({}),
    [demo, setDemo] = useState(null),
    [data, setData] = useState(null),
    [error, notice] = useState(''),
    [socket, setSocket] = useState(null),
    [connected, connect] = useState(false);
  const [signStatus, setSignStatus] = useState(''),
    [signError, setSignError] = useState(''),
    [checking, setChecking] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const chooser = new URLSearchParams(location.search).has('accounts');
  const alternate = new URLSearchParams(window.location.search).get('signin') === 'browser';
  const retryCredential = useRef(null);
  const authTimer = useRef(),
    signing = useRef(false);
  function loginError(message) {
    clearTimeout(authTimer.current);
    setSignStatus('');
    setSignError(message);
  }
  function waiting() {
    clearTimeout(authTimer.current);
    setSignError('');
    retryCredential.current = null;
    setSignStatus('Continue in the Google window…');
    authTimer.current = setTimeout(
      () => loginError('Google did not return a result. Try the other sign-in option below.'),
      60000,
    );
  }
  async function login({ credential }) {
    if (signing.current) return;
    signing.current = true;
    clearTimeout(authTimer.current);
    retryCredential.current = null;
    setChecking(true);
    setSignError('');
    setSignStatus('Verifying your Google account…');
    let accepted = false;
    try {
      const account = await api('login', { token: credential });
      selectAccount(account.id);
      history.replaceState(null, '', '/');
      accepted = true;
      setSignStatus('Opening chats…');
      await refresh();
      setSignStatus('');
    } catch (e) {
      if (!accepted && e.status === 503) {
        retryCredential.current = { credential, until: Date.now() + 60000 };
        const pending = retryCredential.current;
        setTimeout(() => {
          if (retryCredential.current === pending) retryCredential.current = null;
        }, 60000);
      }
      loginError(
        accepted && e.status === 401
          ? 'Your session cookie was not saved. Open MyChat in a regular Chrome window and try again.'
          : e.message,
      );
    } finally {
      signing.current = false;
      setChecking(false);
    }
  }
  const timer = useRef(),
    revision = useRef(0),
    last = useRef({});
  function fail(x) {
    notice(x?.message || x);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notice(''), 5000);
  }
  function expire() {
    revision.current++;
    selectAccount(null);
    presence([]);
    setAccounts([]);
    if (!window.preview)
      api('accounts')
        .then(setAccounts)
        .catch(() => {});
    setData(null);
    setDemo(null);
    setSocket(null);
    last.current = {};
  }
  async function refresh() {
    const n = ++revision.current;
    const next = await api('state', undefined, true);
    if (n !== revision.current) return;
    for (const r of next.rooms) {
      const m = r.last;
      if (!m) continue;
      if (
        last.current[r._id] &&
        last.current[r._id] !== m._id &&
        document.hidden &&
        storage['notify.' + next.me._id] === 'yes' &&
        !next.me.prefs[r._id]?.muted &&
        m.sender !== next.me._id &&
        window.Notification?.permission === 'granted'
      )
        new Notification(r.title || next.people.find((p) => p._id === m.sender)?.name || 'MyChat', {
          body: 'New message',
        });
      last.current[r._id] = m._id;
    }
    setData(next);
  }
  useEffect(() => {
    window.addEventListener('expired', expire);
    if (!window.preview)
      Promise.all([api('config', undefined, true), api('accounts', undefined, true)])
        .then(async ([c, saved]) => {
          configure(c);
          setAccounts(saved);
          const previous = tabAccount();
          const selected =
            saved.find((a) => a.id === previous) || (!previous && saved.length === 1 ? saved[0] : null);
          if (!chooser && selected) {
            selectAccount(selected.id);
            setChecking(true);
            try {
              await refresh();
            } finally {
              setChecking(false);
            }
          }
        })
        .catch((e) => {
          if (e.status !== 401) loginError(e.message);
        });
    return () => {
      clearTimeout(authTimer.current);
      retryCredential.current = null;
      window.removeEventListener('expired', expire);
    };
  }, []);
  const id = data?.me._id;
  const [online, presence] = useState([]);
  useEffect(() => {
    if (!id || demo) return;
    const s = io({ auth: { account: id } });
    const restore = (event) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    setSocket(s);
    let queued;
    const sync = () => {
      clearTimeout(queued);
      queued = setTimeout(() => refresh().catch(fail), 45);
    };
    s.on('connect', () => {
      connect(true);
      sync();
    });
    s.on('presence', (p) => {
      presence(p);
      sync();
    });
    s.on('sync', sync);
    s.on('disconnect', (reason) => {
      connect(false);
      presence([]);
      if (reason === 'io server disconnect') expire();
    });
    s.on('connect_error', (e) => {
      if (e.message === 'Sign in again') expire();
    });
    window.addEventListener('online', sync);
    return () => {
      clearTimeout(queued);
      s.disconnect();
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', sync);
    };
  }, [id, demo]);
  function preview() {
    revision.current++;
    const d = sandbox();
    setDemo(d);
    setData(d.state);
    presence(['0', '1', '3']);
  }
  async function action(b) {
    if (demo) {
      const result = demo.action(b);
      setData({ ...demo.state });
      return result;
    }
    const out = await api('action', b, b.op === 'send');
    if (!socket?.connected) refresh().catch(fail);
    return out;
  }
  const theme = (
    <Button
      title={dark ? 'Light mode' : 'Dark mode'}
      icon={dark ? 'LightMode' : 'DarkMode'}
      onClick={() => {
        storage.theme = dark ? 'light' : 'dark';
        toggle(!dark);
      }}
    />
  );
  return (
    <div className={dark ? 'dark app' : 'app'}>
      {error && (
        <div role="status" className="toast" onClick={() => notice('')}>
          {error}
        </div>
      )}
      {!data ? (
        <main className="welcome">
          <header>
            <strong>
              <span className="mark">
                <Icon name="Send" />
              </span>{' '}
              MyChat
            </strong>
            {theme}
          </header>
          <section className="login">
            <div className="story">
              <div className="orbit">
                <span className="plane">
                  <Icon name="Send" size={68} />
                </span>
                <span className="note n1">Coffee at four? ☕</span>
                <span className="note n2">
                  Count me in! <Icon name="DoneAll" size={17} />
                </span>
              </div>
              <h1>
                Stay close, <br />
                wherever you are.
              </h1>
              <p>Messages, voice notes and video calls in one place.</p>
            </div>
            <div className="signin">
              <img src={logo} alt="MyChat" />
              <h2>{accounts.length ? 'Switch account' : 'Welcome to MyChat'}</h2>
              <p>
                {accounts.length
                  ? 'Choose an account or sign in with another.'
                  : 'Sign in to pick up your conversations.'}
              </p>
              {!!accounts.length && (
                <div className="savedAccounts">
                  {accounts.map((a) => (
                    <button
                      type="button"
                      className="option"
                      disabled={checking}
                      key={a.id}
                      onClick={() => {
                        selectAccount(a.id);
                        location.replace('/');
                      }}
                    >
                      <Avatar name={a.name} />
                      <span className="grow">
                        <b>{a.name}</b>
                        <small>Saved account · {a.id.slice(-4)}</small>
                      </span>
                      <Icon name="ArrowForward" />
                    </button>
                  ))}
                </div>
              )}
              {!window.preview && config.client && (
                <small>Stays signed in for up to 30 days. Log out on shared devices.</small>
              )}
              {config.client && (
                <GoogleOAuthProvider
                  clientId={config.client}
                  onScriptLoadError={() =>
                    loginError('Google sign-in could not load. Check your connection and retry.')
                  }
                >
                  <div hidden={checking}>
                    <GoogleLogin
                      use_fedcm_for_button={alternate}
                      click_listener={waiting}
                      onSuccess={login}
                      onError={() =>
                        loginError(
                          'Google sign-in did not complete. Try the other sign-in option below.',
                        )
                      }
                      width="260"
                    />
                  </div>
                </GoogleOAuthProvider>
              )}
              {signStatus && <div role="status">{signStatus}</div>}
              {signError && (
                <div role="alert" className="loginError">
                  {signError}{' '}
                  <button
                    onClick={() => {
                      const saved = retryCredential.current;
                      if (saved?.until > Date.now()) login(saved);
                      else location.reload();
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
              {config.client && !checking && (
                <a
                  className="switchLogin"
                  href={alternate ? '/?accounts=1' : '/?accounts=1&signin=browser'}
                >
                  {alternate ? 'Use Google popup instead' : 'Having trouble? Try browser sign-in'}
                </a>
              )}
              <button className="outline" disabled={checking} onClick={preview}>
                Try the interactive demo <Icon name="ArrowForward" size={18} />
              </button>
              <small>
                {window.preview
                  ? 'Offline preview · sample data only'
                  : 'No account needed for the demo'}
              </small>
            </div>
          </section>
        </main>
      ) : (
        <Home
          key={id}
          {...{ data, demo, theme, action, socket, online, config, fail, connected }}
          logout={async () => {
            if (!demo) {
              await api('logout');
              selectAccount(null);
              location.replace('/?accounts=1');
              return;
            } else for (const m of demo.posts) if (m.file?.url) URL.revokeObjectURL(m.file.url);
            expire();
          }}
        />
      )}
    </div>
  );
}
function Home({ data, demo, theme, action, socket, online, config, fail, connected, logout }) {
  const { me, rooms, people } = data,
    id = me._id;
  const [collapsed, collapse] = useState(false);
  const [room, select] = useState(''),
    [filter, filterBy] = useState('All'),
    [find, search] = useState(''),
    [modal, open] = useState(''),
    [chosen, choose] = useState([]),
    [name, rename] = useState(''),
    [posts, show] = useState([]),
    [more, setMore] = useState(false),
    [term, setTerm] = useState(''),
    [view, setView] = useState(''),
    [msg, pick] = useState(null),
    [typing, type] = useState({}),
    [focus, setFocus] = useState(document.visibilityState === 'visible');
  const [draft, write] = useState(''),
    [reply, quote] = useState(null),
    [editing, edit] = useState(null),
    [file, attach] = useState(null),
    [busy, lock] = useState(false),
    [progress, percent] = useState(0),
    [emoji, picker] = useState(false),
    [recording, record] = useState(false),
    [mode, tool] = useState('Assistant'),
    [question, ask] = useState(''),
    [answer, output] = useState(''),
    [thinking, think] = useState(false);
  const input = useRef(),
    end = useRef(),
    list = useRef(),
    fileInput = useRef(),
    recorder = useRef(),
    seq = useRef(0),
    typed = useRef(0),
    pending = useRef({}),
    aiRequest = useRef(0),
    drafts = useRef(new Map()),
    activeRoom = useRef(room);
  const [previewURL, previewFile] = useState('');
  useEffect(() => {
    if (!file) {
      previewFile('');
      return;
    }
    const url = URL.createObjectURL(file);
    previewFile(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const [call, callScreen] = useCall(socket, config, fail, people);
  const person = (i) => people.find((p) => p._id === i) || { name: 'Member' };
  const other = (r) => r.members.find((i) => i !== id),
    title = (r) => r.title || person(other(r)).name;
  const pref = (r) => me.prefs[r._id] || {};
  const r = rooms.find((x) => x._id === room),
    peer = r && other(r),
    blocked = me.blocked.includes(peer);
  const act = (b) => action({ room, ...b });
  const safe = (fn) => async () => {
    try {
      await fn();
    } catch (e) {
      fail(e);
    }
  };
  function close() {
    aiRequest.current++;
    think(false);
    output('');
    open('');
    choose([]);
    rename('');
  }
  function stop(cancel = false) {
    const rec = recorder.current;
    if (rec) {
      rec.cancelled = cancel;
      if (rec.state !== 'inactive') rec.stop();
      rec.stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
    }
    record(false);
  }
  function go(i) {
    if (busy) return;
    if (i === room && i) {
      close();
      return;
    }
    if (room && !editing) {
      if (draft.trim()) drafts.current.set(room, draft);
      else drafts.current.delete(room);
    }
    stop(true);
    seq.current++;
    activeRoom.current = i;
    if (!i) collapse(false);
    select(i);
    show([]);
    setMore(false);
    write(drafts.current.get(i) || '');
    attach(null);
    edit(null);
    quote(null);
    setView('');
    setTerm('');
    picker(false);
    close();
  }
  useEffect(() => {
    function visibility() {
      setFocus(!document.hidden);
    }
    function esc(e) {
      if (e.key === 'Escape') {
        close();
        picker(false);
      }
    }
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', esc);
    return () => {
      stop(true);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  useEffect(() => {
    const timers = {};
    function relay({ room, kind, from }) {
      if (kind !== 'typing') return;
      type((old) => ({ ...old, [room]: from }));
      clearTimeout(timers[room]);
      timers[room] = setTimeout(() => type((old) => ({ ...old, [room]: null })), 2400);
    }
    socket?.on('relay', relay);
    return () => {
      socket?.off('relay', relay);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [socket]);
  useEffect(() => {
    for (const x of rooms) {
      const m = x.last,
        read = x._id === room && focus;
      if (x.disabled || !m || (!read && (m.sender === id || demo))) continue;
      const stamp = (read ? x.read : x.received)?.[id] || 0;
      const k = x._id + read;
      if (m.at > stamp && pending.current[k] !== m.at && (!demo || x.unread)) {
        pending.current[k] = m.at;
        action({ op: 'receipt', room: x._id, read, at: m.at }).catch(() => {
          delete pending.current[k];
        });
      }
    }
  }, [data, room, focus]);
  async function history(older = false) {
    if (!room) return;
    const n = ++seq.current;
    const args = { room, search: term.trim().slice(0, 120), star: view === 'Starred' ? '1' : '0' };
    if (older) args.before = posts[0]._id;
    let rows = demo
      ? demo.posts.filter(
          (m) =>
            m.room === room &&
            (!args.search || m.text.toLowerCase().includes(args.search.toLowerCase())) &&
            (args.star === '0' || m.stars.includes(id)),
        )
      : await api('history?' + new URLSearchParams(args));
    if (n !== seq.current) return;
    const panel = list.current,
      h = panel?.scrollHeight || 0;
    const follow = !posts.length || (panel && h - panel.scrollTop - panel.clientHeight < 100);
    setMore(!demo && rows.length === 50);
    if (older) rows = [...rows, ...posts];
    else if (!demo && posts.length > 50 && rows.length === 50) {
      const overlap = posts.findIndex((m) => m._id === rows[0]._id);
      if (overlap > 0) rows = [...posts.slice(0, overlap), ...rows];
    }
    show(rows);
    requestAnimationFrame(() => {
      if (panel && older) panel.scrollTop += panel.scrollHeight - h;
      else if (follow) end.current?.scrollIntoView?.();
    });
  }
  useEffect(() => {
    const t = setTimeout(() => history().catch(fail), term ? 200 : 0);
    return () => {
      clearTimeout(t);
      seq.current++;
    };
  }, [room, data, term, view]);
  function changeView(v) {
    setView(view === v ? '' : v);
    setTerm('');
    show([]);
  }
  function change(t) {
    write(t);
    if (Date.now() - typed.current > 1000) {
      socket?.emit('relay', { room, kind: 'typing' });
      typed.current = Date.now();
    }
  }
  function chooseFile(f) {
    if (!f) return;
    if (
      f.size > 10485760 ||
      !f.size ||
      !/^((image\/(png|jpeg))|(audio\/(webm|mp4))|application\/pdf)/.test(f.type)
    )
      return fail('Choose a JPG, PNG, PDF or voice recording up to 10 MB.');
    attach(f);
    edit(null);
  }
  async function voice() {
    if (recording) return stop();
    if (!navigator.mediaDevices || !window.MediaRecorder)
      return fail('Microphone unavailable in this browser.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (activeRoom.current !== room) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    try {
      const rec = new MediaRecorder(stream),
        parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = () => {
        clearTimeout(rec.timer);
        if (!rec.cancelled && activeRoom.current === room)
          chooseFile(
            new File(parts, rec.mimeType.includes('mp4') ? 'Voice note.m4a' : 'Voice note.webm', {
              type: rec.mimeType.split(';')[0],
            }),
          );
      };
      rec.start();
      recorder.current = rec;
      record(true);
      rec.timer = setTimeout(() => stop(), 120000);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }
  async function send() {
    if (busy || recording || (!draft.trim() && !file) || r.disabled) return;
    lock(true);
    percent(0);
    try {
      let attachment;
      if (file)
        attachment = demo
          ? { name: file.name, size: file.size, type: file.type, url: URL.createObjectURL(file) }
          : await upload(room, file, percent);
      await act({
        op: editing ? 'edit' : 'send',
        text: draft.trim(),
        id: editing?._id,
        reply: reply?._id,
        nonce: uid(),
        file: attachment?._id,
        attachment: demo ? attachment : undefined,
      });
      write(editing ? drafts.current.get(room) || '' : '');
      drafts.current.delete(room);
      edit(null);
      quote(null);
      attach(null);
      picker(false);
      setTerm('');
      setView('');
      requestAnimationFrame(() => end.current?.scrollIntoView?.());
    } finally {
      lock(false);
    }
  }
  const sorted = [...rooms].sort(
    (a, b) =>
      Number(!!pref(b).pinned) - Number(!!pref(a).pinned) ||
      (b.last?.at || b.created) - (a.last?.at || a.created),
  );
  const visible = sorted.filter(
    (x) =>
      title(x).toLowerCase().includes(find.trim().toLowerCase()) &&
      (filter === 'Archived'
        ? pref(x).archived
        : !pref(x).archived &&
          (filter === 'All' || (filter === 'Unread' && x.unread) || (filter === 'Groups' && x.group))),
  );
  function status(x) {
    if (typing[x._id]) return person(typing[x._id]).name.split(' ')[0] + ' is typing…';
    if (x.group) return x.members.length + ' members';
    const p = person(other(x));
    return online.includes(p._id)
      ? 'Online'
      : p.seen
        ? 'Last seen ' + day(p.seen) + ' at ' + time(p.seen)
        : 'Offline';
  }
  function receipt(m) {
    const all = (k) => r.members.every((i) => i === id || r[k]?.[i] >= m.at);
    return (
      <span
        title={all('read') ? 'Read' : all('received') ? 'Delivered' : 'Sent'}
        className={all('read') ? 'read' : ''}
      >
        <Icon name={all('received') || all('read') ? 'DoneAll' : 'Done'} size={16} />
      </span>
    );
  }
  const aiOpen = (m, q = '') => {
    tool(m);
    ask(q);
    output('');
    open('MyChat AI');
  };
  async function runAI() {
    const request = ++aiRequest.current;
    output('');
    think(true);
    try {
      const lines =
        mode === 'Assistant' || mode === 'Grammar'
          ? []
          : posts
              .filter((m) => !m.deleted && m.text)
              .slice(-50)
              .map((m) => person(m.sender).name + ': ' + m.text);
      if (!lines.length && !['Assistant', 'Grammar'].includes(mode))
        throw Error('Open a chat with text messages first.');
      const result = await api('ai', { mode, query: question, lines });
      if (request === aiRequest.current) output(modelText(mode, result));
    } catch (error) {
      if (request === aiRequest.current) throw error;
    } finally {
      if (request === aiRequest.current) think(false);
    }
  }
  async function transcript(m) {
    aiOpen('Transcribe');
    const request = ++aiRequest.current;
    think(true);
    try {
      const result = await api('transcribe/' + m.file._id, {});
      if (request === aiRequest.current) output(result);
    } catch (error) {
      if (request === aiRequest.current) throw error;
    } finally {
      if (request === aiRequest.current) think(false);
    }
  }
  function option(key, text, icon, cb) {
    return (
      <button key={key} className="option" onClick={safe(cb)}>
        <Icon name={icon} />
        {text}
      </button>
    );
  }
  const atBottom = () => input.current?.focus();
  return (
    <main className={'shell ' + (r ? 'selected' : '') + (collapsed ? ' collapsed' : '')}>
      <aside>
        <header>
          <strong>
            <span className="mark">
              <Icon name="Send" />
            </span>{' '}
            MyChat
          </strong>
          {theme}
          <Button
            icon="Settings"
            title="Settings"
            onClick={() => {
              rename(me.name);
              open('Settings');
            }}
          />
        </header>
        <div className="sideTop">
          <div className="row">
            <h1>Chats</h1>
            <Button active title="New chat" icon="Add" onClick={() => open('New chat')} />
          </div>
          <label className="search">
            <Icon name="Search" />
            <input
              placeholder="Search conversations"
              value={find}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="tabs">
            {['All', 'Unread', 'Groups', 'Archived'].map((t) => (
              <button key={t} className={filter === t ? 'picked' : ''} onClick={() => filterBy(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <nav>
          {visible.map((x) => (
            <button
              key={x._id}
              className={'contact ' + (room === x._id ? 'current' : '')}
              onClick={() => go(x._id)}
            >
              <Avatar name={title(x)} group={x.group} online={!x.group && online.includes(other(x))} />
              <span className="grow">
                <b>{title(x)}</b>
                <small>
                  {typing[x._id] ? (
                    status(x)
                  ) : room !== x._id && drafts.current.get(x._id) ? (
                    <>
                      <strong className="draftLabel">Draft · </strong>
                      {drafts.current.get(x._id)}
                    </>
                  ) : (
                    label(x.last)
                  )}
                </small>
              </span>
              <span className="meta">
                {x.last && (
                  <small>
                    {day(x.last.at) === 'Today'
                      ? time(x.last.at)
                      : new Date(x.last.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                  </small>
                )}
                <span>
                  {pref(x).pinned && <Icon name="PushPin" size={15} />}
                  {pref(x).muted && <Icon name="NotificationsOff" size={15} />}
                  {!!x.unread && <em>{x.unread}</em>}
                </span>
              </span>
            </button>
          ))}
          {!visible.length && (
            <p className="hint">
              {rooms.length ? 'No matching conversations' : 'Start a chat with the + button.'}
            </p>
          )}
        </nav>
        <footer>
          <button
            className="contact"
            onClick={() => {
              rename(me.name);
              open('Settings');
            }}
          >
            <Avatar name={me.name} />
            <span className="grow">
              <b>{me.name}</b>
              <small>{demo ? 'Demo · session only' : connected ? 'Connected' : 'Reconnecting…'}</small>
            </span>
          </button>
          <Button title="MyChat AI" icon="AutoAwesome" onClick={() => aiOpen('Assistant')} />
        </footer>
      </aside>
      {!r ? (
        <section className="empty">
          <div className="big">
            <Icon name="ChatBubbleOutline" size={48} />
          </div>
          <h2>Your conversations</h2>
          <p>Select a chat or start a new one.</p>
          <button className="primary" onClick={() => open('New chat')}>
            <Icon name="Add" /> New chat
          </button>
        </section>
      ) : (
        <section
          className="chat"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy && !r.disabled) chooseFile(e.dataTransfer.files[0]);
          }}
        >
          <header>
            <span className="tablet">
              <Button
                title={collapsed ? 'Show chats' : 'Hide chats'}
                icon="Menu"
                onClick={() => collapse(!collapsed)}
              />
            </span>
            <span className="back">
              <Button icon="ArrowBack" title="Back to chats" onClick={() => go('')} />
            </span>
            <Avatar name={title(r)} group={r.group} online={!r.group && online.includes(peer)} />
            <span className="grow">
              <b>{title(r)}</b>
              <small className={typing[room] || (!r.group && online.includes(peer)) ? 'green' : ''}>
                {status(r)}
              </small>
            </span>
            <span className="wide">
              <Button icon="Search" title="Search messages" onClick={() => changeView('Search')} />
            </span>
            {!r.group && (
              <>
                <Button
                  icon="Phone"
                  title="Audio call"
                  disabled={r.disabled}
                  onClick={() => call(room, peer, false)}
                />
                <Button
                  icon="Videocam"
                  title="Video call"
                  disabled={r.disabled}
                  onClick={() => call(room, peer, true)}
                />
              </>
            )}
            <Button icon="MoreHoriz" title="Chat options" onClick={() => open('Chat options')} />
          </header>
          {view && (
            <div className="strip">
              <b>{view}</b>
              <input
                autoFocus
                value={term}
                placeholder="Find a message"
                onChange={(e) => {
                  show([]);
                  setTerm(e.target.value);
                }}
              />
              <Button title="Close search" icon="Close" onClick={() => changeView(view)} />
            </div>
          )}
          <div className="thread" ref={list}>
            {more && (
              <button className="earlier" onClick={safe(() => history(true))}>
                Load earlier messages
              </button>
            )}
            {!posts.length && <p className="hint">{view ? 'No matching messages' : 'Say hello 👋'}</p>}
            {posts.map((m, i) => {
              const own = m.sender === id,
                ref = posts.find((x) => x._id === m.reply);
              return (
                <React.Fragment key={m._id}>
                  {(!i || date(posts[i - 1].at) !== date(m.at)) && (
                    <div className="day">{day(m.at)}</div>
                  )}
                  <article className={own ? 'mine' : ''}>
                    <div className="bubble">
                      {r.group && !own && <b>{person(m.sender).name}</b>}
                      {m.forwarded && <small>Forwarded</small>}
                      {m.reply && <blockquote>{ref ? label(ref) : 'Earlier message'}</blockquote>}
                      {m.file && (
                        <Media file={m.file} transcribe={!demo ? () => openTranscript(m) : null} />
                      )}
                      <div className="body">{m.deleted ? <i>Message deleted</i> : m.text}</div>
                      <div className="stamp">
                        {m.stars.includes(id) && '★ '}
                        {m.edited && !m.deleted && 'edited · '}
                        {time(m.at)} {own && receipt(m)}
                      </div>
                      {Object.values(m.reactions).some(Boolean) && (
                        <div>{Object.values(m.reactions).join(' ')}</div>
                      )}
                    </div>
                    {!m.deleted && (
                      <Button
                        title="Message actions"
                        icon="MoreHoriz"
                        onClick={() => {
                          pick(m);
                          open('Message');
                        }}
                      />
                    )}
                  </article>
                </React.Fragment>
              );
            })}
            <div ref={end} />
          </div>
          {r.disabled ? (
            <div className="strip">
              {blocked ? 'You blocked this contact. Unblock in chat options.' : 'Messaging unavailable'}
            </div>
          ) : (
            <div className="compose">
              {(reply || editing || file) && (
                <div className="strip">
                  <span className="grow">
                    {file ? file.name : (reply ? 'Replying · ' : 'Editing · ') + label(reply || editing)}
                  </span>
                  <Button
                    title="Cancel attachment or edit"
                    icon="Close"
                    onClick={() => {
                      if (editing) write(drafts.current.get(room) || '');
                      attach(null);
                      quote(null);
                      edit(null);
                    }}
                  />
                </div>
              )}
              {emoji && (
                <div className="emoji">
                  {emojis.map((e) => (
                    <button
                      key={e}
                      onClick={() => {
                        change(draft + e);
                        picker(false);
                        atBottom();
                      }}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}
              {file && previewURL && (
                <div className="attachPreview">
                  {file.type.startsWith('image') ? (
                    <img alt="Attachment preview" src={previewURL} />
                  ) : file.type.startsWith('audio') ? (
                    <audio controls src={previewURL} />
                  ) : (
                    <a href={previewURL} target="_blank" rel="noreferrer">
                      Preview PDF
                    </a>
                  )}
                </div>
              )}
              {busy && file && <progress value={progress} max="100" />}
              <div className="bar">
                <Button title="Emoji" icon="SentimentSatisfiedAlt" onClick={() => picker(!emoji)} />
                <Button
                  title="Attach file"
                  icon="AttachFile"
                  disabled={busy || recording}
                  onClick={() => fileInput.current.click()}
                />
                <input
                  hidden
                  type="file"
                  ref={fileInput}
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={(e) => {
                    chooseFile(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
                <textarea
                  aria-label="Message"
                  rows="1"
                  ref={input}
                  maxLength="4000"
                  disabled={busy || recording}
                  placeholder={recording ? 'Recording…' : 'Message'}
                  value={draft}
                  onChange={(e) => change(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      safe(send)();
                    }
                  }}
                />
                <Button
                  title="AI tools"
                  icon="AutoAwesome"
                  onClick={() => aiOpen(draft ? 'Grammar' : 'Summary', draft)}
                />
                {((!draft && !file) || recording) && (
                  <Button
                    icon={recording ? 'Stop' : 'Mic'}
                    title={recording ? 'Stop recording' : 'Record voice note'}
                    onClick={safe(voice)}
                  />
                )}
                <Button
                  active
                  title="Send message"
                  icon="Send"
                  disabled={busy || recording || (!file && !draft.trim())}
                  onClick={safe(send)}
                />
              </div>
            </div>
          )}
        </section>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === 'Settings' && (
            <>
              <label>
                Display name
                <input
                  className="field"
                  maxLength="50"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={!name.trim()}
                onClick={safe(async () => {
                  await act({ op: 'profile', name: name.trim() });
                  close();
                })}
              >
                Save profile
              </button>
              {option('theme', 'Switch theme', 'DarkMode', () => {
                theme.props.onClick();
                close();
              })}
              {!demo &&
                option(
                  'alerts',
                  storage['notify.' + id] === 'yes' ? 'Disable notifications' : 'Enable notifications',
                  'NotificationsOff',
                  async () => {
                    if (!window.Notification) return fail('Notifications unavailable');
                    if (storage['notify.' + id] === 'yes') storage['notify.' + id] = 'no';
                    else if ((await Notification.requestPermission()) === 'granted')
                      storage['notify.' + id] = 'yes';
                    else return fail('Notification permission denied');
                    close();
                  },
                )}
              {!demo &&
                option('accounts', 'Switch account', 'Settings', () => location.assign('/?accounts=1'))}
              {!demo && (
                <a className="option" href="/?accounts=1" target="_blank" rel="noopener">
                  <Icon name="Add" />
                  Add account in a new tab
                </a>
              )}
              {option('exit', demo ? 'Exit demo' : 'Log out', 'Logout', logout)}
            </>
          )}
          {['New chat', 'New group'].includes(modal) && (
            <>
              {modal === 'New chat' ? (
                option('group', 'New group', 'Group', () => open('New group'))
              ) : (
                <input
                  className="field"
                  placeholder="Group name"
                  maxLength="60"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              )}
              {people.length === 1 && (
                <p>Ask a friend to sign in on this server. Contacts appear after their first sign-in.</p>
              )}
              {people
                .filter((p) => p._id !== id)
                .map((p) => (
                  <button
                    key={p._id}
                    className="option"
                    onClick={safe(async () => {
                      if (modal === 'New chat') go(await act({ op: 'create', members: [p._id] }));
                      else
                        choose(
                          chosen.includes(p._id)
                            ? chosen.filter((x) => x !== p._id)
                            : [...chosen, p._id],
                        );
                    })}
                  >
                    <Avatar name={p.name} />
                    {p.name}
                    {chosen.includes(p._id) && <Icon name="Check" />}
                  </button>
                ))}
              {modal === 'New group' && (
                <button
                  className="primary"
                  disabled={!name.trim() || chosen.length < 2}
                  onClick={safe(async () =>
                    go(await act({ op: 'create', members: chosen, title: name.trim() })),
                  )}
                >
                  Create group · {chosen.length} selected
                </button>
              )}
            </>
          )}
          {modal === 'Chat options' && r && (
            <>
              {r.group && <p>{r.members.map((i) => person(i).name).join(', ')}</p>}
              {option('search', 'Search messages', 'Search', () => {
                changeView('Search');
                close();
              })}
              {option('star', 'Starred messages', 'Star', () => {
                changeView('Starred');
                close();
              })}
              {[
                ['pinned', 'Pin chat', 'Unpin chat', 'PushPin'],
                ['muted', 'Mute notifications', 'Unmute notifications', 'NotificationsOff'],
                ['archived', 'Archive', 'Unarchive', 'Archive'],
                ...(!r.group ? [['blocked', 'Block contact', 'Unblock contact', 'Lock']] : []),
              ].map(([key, a, b, icon]) => {
                const value = key === 'blocked' ? blocked : pref(r)[key];
                return option(key, value ? b : a, icon, async () => {
                  await act({ op: 'pref', key, value: !value });
                  if (key === 'archived') go('');
                  close();
                });
              })}
            </>
          )}
          {modal === 'Message' && msg && (
            <>
              <div className="emoji">
                {emojis.slice(0, 6).map((e) => (
                  <button
                    key={e}
                    onClick={safe(async () => {
                      await act({ op: 'react', id: msg._id, emoji: msg.reactions[id] === e ? '' : e });
                      close();
                    })}
                  >
                    {e}
                  </button>
                ))}
              </div>
              {option('reply', 'Reply', 'Reply', () => {
                if (editing) write(drafts.current.get(room) || '');
                edit(null);
                quote(msg);
                close();
                atBottom();
              })}
              {option('star', msg.stars.includes(id) ? 'Unstar' : 'Star', 'Star', async () => {
                await act({ op: 'star', id: msg._id, value: !msg.stars.includes(id) });
                close();
              })}
              {option('forward', 'Forward', 'Forward', () => open('Forward to'))}
              {msg.text &&
                option('copy', 'Copy text', 'ContentCopy', async () => {
                  await navigator.clipboard.writeText(msg.text);
                  close();
                })}
              {msg.sender === id &&
                msg.text &&
                option('edit', 'Edit', 'Edit', () => {
                  quote(null);
                  attach(null);
                  if (!editing) drafts.current.set(room, draft);
                  edit(msg);
                  write(msg.text);
                  close();
                  atBottom();
                })}
              {msg.sender === id && option('delete', 'Delete', 'Delete', () => open('Delete message?'))}
            </>
          )}
          {modal === 'Delete message?' && (
            <button
              className="danger"
              onClick={safe(async () => {
                await act({ op: 'delete', id: msg._id });
                close();
              })}
            >
              Delete for everyone
            </button>
          )}
          {modal === 'Forward to' &&
            rooms
              .filter((x) => !x.disabled)
              .map((x) =>
                option(x._id, title(x), 'Forward', async () => {
                  await act({ op: 'forward', id: msg._id, room: x._id, nonce: uid() });
                  go(x._id);
                }),
              )}
          {modal === 'Transcribe voice note' && (
            <>
              <p>Process this audio locally using Whisper?</p>
              <button className="primary" onClick={safe(() => transcript(msg))}>
                Transcribe
              </button>
            </>
          )}
          {modal === 'MyChat AI' && (
            <>
              <p>
                {demo
                  ? 'AI needs the local server and models. Demo messages stay on this device.'
                  : 'Runs on the configured local AI service. Nothing is sent to your contacts automatically.'}
              </p>
              {mode !== 'Transcribe' && (
                <>
                  <select
                    className="field"
                    aria-label="AI task"
                    disabled={thinking}
                    value={mode}
                    onChange={(e) => {
                      tool(e.target.value);
                      ask(e.target.value === 'Grammar' ? draft : '');
                      output('');
                    }}
                  >
                    {(r
                      ? ['Assistant', 'Summary', 'Reply', 'Grammar', 'Translate', 'Semantic search']
                      : ['Assistant']
                    ).map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  {!['Summary', 'Reply'].includes(mode) && (
                    <textarea
                      className="field"
                      maxLength="4000"
                      placeholder={
                        mode === 'Translate'
                          ? 'Target language, e.g. Hindi'
                          : mode === 'Grammar'
                            ? 'Paste a draft'
                            : 'Type your question'
                      }
                      disabled={thinking}
                      value={question}
                      onChange={(e) => {
                        ask(e.target.value);
                        output('');
                      }}
                    />
                  )}
                  {!['Grammar', 'Assistant'].includes(mode) && (
                    <small>Uses up to 50 visible text messages.</small>
                  )}
                  <button
                    disabled={
                      demo || thinking || (!question.trim() && !['Summary', 'Reply'].includes(mode))
                    }
                    className="primary"
                    onClick={safe(runAI)}
                  >
                    Run locally
                  </button>
                </>
              )}
              {thinking && <p>Processing…</p>}
              {answer && (
                <>
                  <p className="body">{answer}</p>
                  {r && !r.disabled && !editing && !busy && !recording && (
                    <button
                      className="outline"
                      onClick={() => {
                        write(answer.slice(0, 4000));
                        close();
                      }}
                    >
                      Use as draft
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </Modal>
      )}
      {callScreen}
    </main>
  );
  function openTranscript(m) {
    pick(m);
    open('Transcribe voice note');
  }
}
createRoot(document.getElementById('root')).render(<App />);
