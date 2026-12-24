const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const load = createRequire(require.resolve('../client/package.json'));
const { JSDOM } = load('jsdom');
const { EventEmitter } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
test('video call controls toggle only the selected track and release both on hangup', async (t) => {
  const dom = new JSDOM('<div id="app"></div>', { pretendToBeVisual: true });
  global.window = dom.window;
  global.document = window.document;
  const React = load('react');
  const { createRoot } = load('react-dom/client');
  const { code } = load('@babel/core').transformFileSync('client/src/calls.jsx', {
    presets: [load.resolve('@babel/preset-react')],
    plugins: [load.resolve('@babel/plugin-transform-modules-commonjs')],
    configFile: false,
  });
  const api = {};
  new Function('exports', 'require', code)(api, (name) =>
    name === './icons' ? () => null : load(name),
  );
  const tracks = ['audio', 'video'].map((kind) => ({
    kind,
    enabled: true,
    stop() {
      this.stopped = true;
    },
  }));
  const stream = {
    getTracks: () => tracks,
    getAudioTracks: () => [tracks[0]],
    getVideoTracks: () => [tracks[1]],
  };
  Object.defineProperty(global, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => stream } },
  });
  let peer;
  global.RTCPeerConnection = class {
    constructor() {
      peer = this;
    }
    addTrack() {}
    close() {
      this.closed = true;
    }
    async createOffer() {
      return {};
    }
    async setLocalDescription(desc) {
      this.localDescription = desc;
    }
  };
  const socket = new EventEmitter();
  socket.connected = true;
  socket.emit = () => true; // A socket sends outgoing offers to the other peer.
  let start;
  function App() {
    const [place, screen] = api.useCall(socket, {}, assert.fail, []);
    start = place;
    return screen;
  }
  const root = createRoot(document.getElementById('app'));
  t.after(() => {
    root.unmount();
    dom.window.close();
  });
  root.render(React.createElement(App));
  await wait(60);
  await start('test', '202', true);
  peer.connectionState = 'connected';
  peer.onconnectionstatechange();
  await wait(45);
  assert.equal(document.querySelector('time').textContent, '00:00');
  async function click(label) {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
    assert.ok(button, label);
    button.click();
    await wait(20);
  }
  await click('Mute');
  assert.deepEqual(
    tracks.map((t) => t.enabled),
    [false, true],
  );
  await click('Camera off');
  assert.deepEqual(
    tracks.map((t) => t.enabled),
    [false, false],
  );
  await click('Unmute');
  await click('Camera on');
  assert.ok(tracks.every((t) => t.enabled));
  await click('Hang up');
  assert.ok(peer.closed && tracks.every((t) => t.stopped));
  assert.equal(document.querySelector('.call'), null);
});
