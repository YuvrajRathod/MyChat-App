import React, { useState, useEffect, useRef } from 'react';
import Icon from './icons';
function Timer({ since }) {
  const [seconds, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(Math.floor((Date.now() - since) / 1000)), 1000);
    return () => clearInterval(id);
  }, [since]);
  return (
    <time>
      {[Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')}
    </time>
  );
}
export function useCall(socket, config, fail, people) {
  const current = useRef(),
    [call, setCall] = useState(null),
    local = useRef(),
    remote = useRef();
  function show(c) {
    current.current = c;
    setCall(c ? { ...c } : null);
  }
  function relay(c, kind, payload) {
    socket?.emit('relay', { room: c.room, kind, payload: { ...payload, token: c.token } });
  }
  function end(send = true) {
    const c = current.current;
    if (!c) return;
    if (send) relay(c, 'end', {});
    clearTimeout(c.timer);
    c.pc?.close();
    c.stream?.getTracks().forEach((t) => t.stop());
    show(null);
  }
  function toggle(kind) {
    const c = current.current;
    const track = c?.stream?.getTracks().find((t) => t.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    show(c);
  }
  async function start(c) {
    if (!socket?.connected) return fail('Calls need two connected accounts on the local server.');
    try {
      c.pending = false;
      show(c);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: c.video });
      if (!current.current || current.current.token !== c.token) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      c.stream = stream;
      const pc = new RTCPeerConnection({ iceServers: config.ice || [] });
      Object.assign(c, { pc, stream, pending: false });
      show(c);
      if (local.current) local.current.srcObject = stream;
      for (const track of stream.getTracks()) pc.addTrack(track, stream);
      pc.ontrack = (e) => {
        if (remote.current) remote.current.srcObject = e.streams[0];
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) relay(c, 'ice', { candidate: e.candidate });
      };
      pc.onconnectionstatechange = () => {
        if (current.current?.pc !== pc) return;
        if (pc.connectionState === 'connected') {
          clearTimeout(c.timer);
          c.active = true;
          c.since ??= Date.now();
          show(c);
        }
        if (pc.connectionState === 'failed') {
          fail('Call failed. Check your network or TURN configuration.');
          end();
        }
      };
      if (c.offer) {
        await pc.setRemoteDescription(c.offer);
        for (const item of c.queue) await pc.addIceCandidate(item);
        await pc.setLocalDescription(await pc.createAnswer());
        relay(c, 'answer', { desc: pc.localDescription });
      } else {
        await pc.setLocalDescription(await pc.createOffer());
        relay(c, 'offer', { desc: pc.localDescription, video: c.video });
      }
    } catch (e) {
      if (current.current !== c) return;
      fail(e.message);
      end();
    }
  }
  function timed(c) {
    c.timer = setTimeout(() => {
      if (current.current?.token === c.token) end();
    }, 45000);
    return c;
  }
  useEffect(() => {
    async function receive({ room, from, kind, payload: p }) {
      if (kind === 'typing' || !p) return;
      const c = current.current;
      if (kind === 'offer') {
        if (c) {
          relay({ room, token: p.token }, 'end', {});
          return;
        }
        show(
          timed({
            room,
            from,
            token: p.token,
            video: !!p.video,
            offer: p.desc,
            pending: true,
            queue: [],
          }),
        );
        return;
      }
      if (!c || c.room !== room || c.token !== p.token) return;
      try {
        if (kind === 'end') end(false);
        if (kind === 'answer' && c.pc) {
          await c.pc.setRemoteDescription(p.desc);
          for (const item of c.queue) await c.pc.addIceCandidate(item);
        }
        if (kind === 'ice') {
          if (c.pc?.remoteDescription) await c.pc.addIceCandidate(p.candidate);
          else c.queue.push(p.candidate);
        }
      } catch {
        end();
        fail('Could not connect call');
      }
    }
    socket?.on('relay', receive);
    return () => {
      socket?.off('relay', receive);
      end(false);
    };
  }, [socket]);
  return [
    (room, from, video) => start(timed({ room, from, video, token: crypto.randomUUID(), queue: [] })),
    call && (
      <div className="shade">
        <section className="modal call">
          <h2>{people.find((p) => p._id === call.from)?.name}</h2>
          <p>
            {call.pending ? 'Incoming' : call.active ? 'Connected' : 'Connecting…'}{' '}
            {call.video ? 'video' : 'audio'} call {call.active && <Timer since={call.since} />}
          </p>
          <video autoPlay playsInline hidden={!call.video || call.pending} ref={remote} />
          <video autoPlay muted playsInline hidden={!call.video || call.pending} ref={local} />
          <div className="row callControls">
            {call.stream && (
              <button className="outline" onClick={() => toggle('audio')}>
                {call.stream.getAudioTracks()[0]?.enabled ? 'Mute' : 'Unmute'}
              </button>
            )}
            {call.stream && call.video && (
              <button className="outline" onClick={() => toggle('video')}>
                {call.stream.getVideoTracks()[0]?.enabled ? 'Camera off' : 'Camera on'}
              </button>
            )}
            {call.pending && (
              <button className="primary" onClick={() => start(current.current)}>
                Accept
              </button>
            )}
            <button className="danger" onClick={() => end()}>
              <Icon name="CallEnd" /> {call.pending ? 'Decline' : 'Hang up'}
            </button>
          </div>
        </section>
      </div>
    ),
  ];
}
