// 방 번호로 두 사람을 잇는다.
//  1) PeerJS 안내소 → 브라우저끼리 직접 연결
//  2) 공개 MQTT 중계 서버(쪽지함) → 브라우저끼리 직접 연결 (안내소가 막혔을 때)
//  3) 직접 연결이 안 되는 인터넷이면 쪽지함으로 계속 주고받는다
// (2026-12 ntfy.sh 는 웹페이지에서 보내는 쪽지를 403 blocked 로 거절해서 쓰지 않는다)
// 쪽지 내용은 두 사람만 아는 열쇠(ECDH → AES-GCM)로 잠근다.
const VER = 2, ID = c => 'kkeutmal-v1-' + c, BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], TOPIC = c => 'kkeutmal/v1/' + c;
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const HOLD = 30000; // 끊긴 친구를 기다려 주는 시간
export const WHY = {
  blocked: '연결을 도와주는 서버에 닿지 않아요. 인터넷이 막고 있을 수 있으니 휴대폰 핫스팟으로 바꿔 보세요.',
  none: '그 번호의 방을 찾지 못했어요. 번호가 맞는지, 방장 화면이 켜져 있는지 확인해 주세요.',
  ice: '친구의 방은 찾았지만 연결되지 않았어요. 잠시 뒤 다시 해 보세요.',
  full: '이미 두 사람이 있는 방이에요.', ver: '게임 버전이 달라요. 두 사람 모두 새로고침해 주세요.',
  gone: '친구와 연결이 끊겼어요.', left: '친구가 방을 나갔어요.',
};
const force = new URLSearchParams(location.search).get('net'); // 시험용: box | relay

const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const EC = { name: 'ECDH', namedCurve: 'P-256' }, rid = n => b64(crypto.getRandomValues(new Uint8Array(n)));
const newKeys = async () => { const k = await crypto.subtle.generateKey(EC, false, ['deriveKey']); return { priv: k.privateKey, pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)) }; };
const shared = async (priv, pub) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', un64(pub), EC, false, []) }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const lock = async (key, t) => { const n = crypto.getRandomValues(new Uint8Array(12)); return { n: b64(n), c: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: n }, key, new TextEncoder().encode(t))) }; };
const unlock = async (key, m) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(m.n) }, key, un64(m.c)));

// 쪽지함: MQTT 3.1.1 에서 필요한 만큼만(접속·구독·보내기·살아 있음 신호) 직접 썼다
function mqtt(url, code, onMsg, onUp, onDown) {
  const enc = new TextEncoder(), dec = new TextDecoder(), str = t => { const b = enc.encode(t); return [b.length >> 8, b.length & 255, ...b]; };
  const pack = (head, body) => { const len = []; let n = body.length; do { let b = n % 128; n = n >> 7; if (n) b |= 128; len.push(b); } while (n); return new Uint8Array([head, ...len, ...body]); };
  let ws = null, up = false, off = false, t = 0, ping = 0, buf = new Uint8Array(0); const q = [];
  const down = () => { clearInterval(ping); if (up) { up = false; onDown?.(); } if (off) return; clearTimeout(t); t = setTimeout(go, 2000); };
  const out = o => ws.send(pack(0x30, [...str(TOPIC(code)), ...enc.encode(JSON.stringify(o))]));
  function packet(type, b) {
    if (type === 2) { if (b[1] !== 0) return ws.close(); ws.send(pack(0x82, [0, 1, ...str(TOPIC(code)), 0])); }
    else if (type === 9) { up = true; ping = setInterval(() => ws.readyState === 1 && ws.send(pack(0xc0, [])), 25000); onUp?.(); for (const o of q.splice(0)) out(o); }
    else if (type === 3) { let m; try { m = JSON.parse(dec.decode(b.subarray(2 + (b[0] << 8 | b[1])))); } catch { return; } if (m && typeof m === 'object') onMsg(m); }
  }
  function go() {
    if (off) return; buf = new Uint8Array(0); const w = ws = new WebSocket(url, 'mqtt'); w.binaryType = 'arraybuffer';
    w.onopen = () => w.send(pack(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('kk' + crypto.randomUUID().slice(0, 18))]));
    w.onmessage = e => {
      if (w !== ws || off) return; const a = new Uint8Array(buf.length + e.data.byteLength); a.set(buf); a.set(new Uint8Array(e.data), buf.length); buf = a;
      for (;;) { let n = 0, k = 1, sh = 0; for (;; k++) { if (k >= buf.length) return; n |= (buf[k] & 127) << sh; sh += 7; if (!(buf[k] & 128)) break; } if (buf.length < k + 1 + n) return; const b = buf.slice(k + 1, k + 1 + n), type = buf[0] >> 4; buf = buf.slice(k + 1 + n); packet(type, b); }
    };
    w.onclose = () => { if (w === ws) down(); };
  }
  const wake = () => { if (document.visibilityState === 'visible' && ws?.readyState === 3) { clearTimeout(t); go(); } };
  document.addEventListener('visibilitychange', wake); go();
  return { post(o) { if (up && ws.readyState === 1) out(o); else if (q.length < 40) q.push(o); }, again() { const w = ws; if (off) return; clearInterval(ping); up = false; go(); w?.close(); }, close() { off = true; clearTimeout(t); clearInterval(ping); document.removeEventListener('visibilitychange', wake); ws?.close(); } };
}
// 공개 서버는 열에 한 번쯤 쪽지를 넘겨주지 못한다(여러 대가 나눠 돌아서). 두 곳에 함께 보내고 먼저 온 것만 쓴다
function mailbox(code, onMsg, onUp, onDown) {
  const seen = new Set(); let ups = 0;
  const take = m => { if (typeof m.i !== 'string' || seen.has(m.i)) return; seen.add(m.i); if (seen.size > 600) seen.delete(seen.values().next().value); onMsg(m); };
  const all = BROKERS.map(u => { let on = false; return mqtt(u, code, take, () => { if (!on) { on = true; ups++; } onUp?.(); }, () => { if (on) { on = false; ups--; } if (!ups) onDown?.(); }); });
  return { post(o) { const m = { ...o, i: rid(6) }; for (const b of all) b.post(m); }, again() { for (const b of all) b.again(); }, close() { for (const b of all) b.close(); } };
}
const gathered = pc => new Promise(r => {
  const done = () => r({ type: pc.localDescription.type, sdp: pc.localDescription.sdp.replace(/a=candidate:\S+ \d+ tcp .*\r\n/gi, '') });
  if (pc.iceGatheringState === 'complete') return done();
  pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done()); setTimeout(done, 2500);
});

// ---- 연결 하나. 어떤 길로 이어졌든 모양이 같다 ----
function pipe(relay = false) {
  const p = { relay, open: false, gone: false, onopen: null, ondata: null, onclose: null, raw: null, kill: null,
    up() { if (p.open || p.gone) return; p.open = true; p.onopen?.(); },
    send(o) { if (p.open && !p.gone) try { p.raw(JSON.stringify(o)); } catch { } },
    data(s) { if (p.gone || typeof s !== 'string' || s.length > 60000) return; let o; try { o = JSON.parse(s); } catch { return; } if (o && typeof o === 'object') p.ondata?.(o); },
    close() { if (p.gone) return; p.gone = true; p.open = false; try { p.kill?.(); } catch { } p.onclose?.(); } };
  return p;
}
function peerPipe(c) { const p = pipe(); p.raw = s => c.send(s); p.kill = () => c.close(); c.on('open', p.up); c.on('data', p.data); c.on('close', p.close); c.on('error', p.close); if (c.open) queueMicrotask(p.up); return p; }
function rtcPipe(pc) {
  const p = pipe(); p.kill = () => pc.close();
  p.use = dc => { p.raw = s => dc.send(s); dc.onopen = p.up; dc.onmessage = e => p.data(e.data); dc.onclose = p.close; if (dc.readyState === 'open') p.up(); };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') p.close(); }); return p;
}
// 긴 글은 나눠 보낸다
function boxPipe(box, key, tag) {
  const p = pipe(true), late = new Map(); let q = Promise.resolve(), part = '', no = 0, next = 0, gap = 0;
  p.raw = s => { for (let i = 0; i < s.length; i += 700) { const last = i + 700 >= s.length, t = (last ? '.' : '+') + s.slice(i, i + 700), n = no++; q = q.then(async () => { box.post({ ...tag, r: 1, s: n, ...await lock(key, t) }); }).catch(() => p.close()); } };
  // 번호 순서대로 꺼낸다. 빠진 쪽지가 6초 넘게 안 오면 끊고 다시 잇는다
  p.take = async m => {
    if (!Number.isInteger(m.s) || m.s < next || late.size > 60) return; late.set(m.s, m);
    while (late.has(next)) { const x = late.get(next); late.delete(next++); clearTimeout(gap); gap = 0; try { const t = await unlock(key, x); part += t.slice(1); if (t[0] === '.') { const s = part; part = ''; p.data(s); } } catch { } }
    if (late.size && !gap) gap = setTimeout(p.close, 6000);
  };
  p.kill = () => clearTimeout(gap);
  return p;
}
// 몇 초마다 신호를 보내 끊긴 것을 알아챈다
function heartbeat(p) {
  let seen = Date.now(); const f = p.ondata; p.ondata = o => { seen = Date.now(); if (o.t !== 'hi') f(o); };
  const t = setInterval(() => { if (Date.now() - seen > (p.relay ? 22000 : 15000)) p.close(); else p.send({ t: 'hi' }); }, p.relay ? 6000 : 3000); return () => clearInterval(t);
}

// ---- 방장 ----
// on: code(번호) join(이름) msg(글) drop() back() gone(이유) fail(이유)
export function host(myName, on) {
  let code = '', peer = null, box = null, dead = false, shown = false, boxUp = false, peerUp = false, again = 0, seat = null; const wait = new Map();
  const ready = () => { if (!dead && !shown) { shown = true; clearTimeout(limit); on.code(code); } };
  const clearSeat = why => { if (!seat) return; clearTimeout(seat.t); seat.stop?.(); const s = seat; seat = null; s.p?.close(); on.gone(why); };
  const accept = p => {
    let mine = false;
    p.ondata = o => {
      if (dead) return;
      if (mine) { if (seat?.p !== p) return; if (o.t === 'bye') return clearSeat('left'); return on.msg(o); }
      if (o.t !== 'join') return;
      const no = why => { p.send({ t: 'no', why }); setTimeout(p.close, 600); };
      if (o.v !== VER) return no('ver');
      const name = cleanName(o.name);
      if (seat) {
        if (o.key !== seat.key) return no('full');
        clearTimeout(seat.t); seat.stop?.(); const old = seat.p; seat.p = p; mine = true; if (old && old !== p) old.close();
        p.send({ t: 'seat', key: seat.key, name: myName }); seat.stop = heartbeat(p); return on.back();
      }
      mine = true; seat = { key: rid(9), p, name }; p.send({ t: 'seat', key: seat.key, name: myName }); seat.stop = heartbeat(p); on.join(name);
    };
    p.onclose = () => { if (dead || seat?.p !== p) return; seat.stop?.(); seat.p = null; on.drop(); seat.t = setTimeout(() => clearSeat('gone'), HOLD); };
  };
  const viaPeer = () => {
    if (dead || force) return;
    const p = peer = new Peer(ID(code), { config: ICE }); let up = false, done = false;
    const fail = taken => { if (done || up || dead || p !== peer) return; done = true; clearTimeout(slow); p.destroy(); if (taken && !shown) return start(); peerUp = false; if (boxUp) ready(); again = setTimeout(viaPeer, 6000); };
    const slow = setTimeout(fail, 10000);
    p.on('open', () => { if (dead || p !== peer || done) return; up = peerUp = true; clearTimeout(slow); ready(); });
    p.on('connection', c => accept(peerPipe(c)));
    p.on('disconnected', () => { if (!dead && up && p === peer) setTimeout(() => { if (!dead && !p.destroyed && p.disconnected) p.reconnect(); }, 1500); });
    p.on('error', e => {
      if (!up) return fail(e.type === 'unavailable-id');
      if (!dead && (p.disconnected || p.destroyed)) { clearTimeout(again); again = setTimeout(() => { if (dead || p !== peer) return; if (p.destroyed) viaPeer(); else if (p.disconnected) p.reconnect(); }, 4000); }
    });
  };
  const viaBox = () => {
    const my = code;
    const bx = box = mailbox(my, async g => {
      try {
        if (dead || my !== code || typeof g.g !== 'string') return;
        const q = wait.get(g.g);
        if (g.k && q) { if (q.offer) bx.post(q.offer); } // 답이 사라졌을 수 있으니 다시 보낸다
        else if (g.k) {
          if (wait.size >= 12) wait.delete(wait.keys().next().value);
          const s = { key: null, pc: null, rp: null }; wait.set(g.g, s);
          const k = await newKeys(); s.key = await shared(k.priv, g.k);
          const pc = s.pc = new RTCPeerConnection(ICE), p = rtcPipe(pc); accept(p); p.use(pc.createDataChannel('g', { ordered: true }));
          await pc.setLocalDescription(await pc.createOffer());
          s.offer = { to: g.g, k: k.pub, ...await lock(s.key, JSON.stringify(await gathered(pc))) }; bx.post(s.offer);
          setTimeout(() => { if (!p.open) p.close(); }, 40000);
        } else if (g.r && q?.key) {
          if (!q.rp) { q.rp = boxPipe(bx, q.key, { to: g.g }); accept(q.rp); q.rp.up(); }
          await (q.line = (q.line || Promise.resolve()).then(() => q.rp.take(g)));
        } else if (g.c && q?.key && !q.ans) { q.ans = true; await q.pc.setRemoteDescription(JSON.parse(await unlock(q.key, g))); }
      } catch { }
    }, () => { boxUp = true; if (!peerUp) setTimeout(ready, force ? 0 : 3500); }, () => { boxUp = false; });
  };
  const start = () => { clearTimeout(again); box?.close(); wait.clear(); boxUp = false; code = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000); viaBox(); viaPeer(); };
  const wake = () => { if (document.visibilityState === 'visible' && !dead && peer && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { } };
  const limit = setTimeout(() => { if (!shown && !dead) { close(); on.fail('blocked'); } }, 25000);
  const close = () => { if (dead) return; seat?.p?.send({ t: 'bye' }); dead = true; clearTimeout(limit); clearTimeout(again); clearTimeout(seat?.t); seat?.stop?.(); removeEventListener('pagehide', close); document.removeEventListener('visibilitychange', wake); const s = seat, p = peer; setTimeout(() => { box?.close(); s?.p?.close(); p?.destroy(); }, 500); };
  addEventListener('pagehide', close); document.addEventListener('visibilitychange', wake); start();
  return { send: o => seat?.p?.send(o), close, get relay() { return !!seat?.p?.relay; } };
}

// ---- 손님 ----
// on: ready(방장 이름) msg(글) drop() back() fail(이유)
export function guest(code, myName, on) {
  let dead = false, key = null, cur = null, stop = null, began = 0, offs = [];
  const clean = () => { for (const f of offs) try { f(); } catch { } offs = []; };
  const end = why => { if (dead) return; shut(); on.fail(why); };
  const shut = () => { dead = true; stop?.(); removeEventListener('pagehide', close); const c = cur, o = offs; offs = []; setTimeout(() => { c?.close(); for (const f of o) try { f(); } catch { } }, 500); };
  const close = () => { if (dead) return; cur?.send({ t: 'bye' }); shut(); };
  const retry = why => { if (dead) return; if (key && Date.now() - began < HOLD) setTimeout(() => !dead && !cur && attempt(), 1200); else end(key ? 'gone' : why); };
  function attempt() {
    clean(); let over = false, found = false, reached = false; const down = {};
    const mine = []; offs = mine; const later = (f, ms) => { const t = setTimeout(f, ms); mine.push(() => clearTimeout(t)); };
    const lose = (k, why) => { if (over || dead || down[k]) return; down[k] = why; if (k === 'peer') viaBox(); if (down.peer && down.box) { over = true; clean(); retry(found ? 'ice' : down.peer === 'none' || down.box === 'none' ? 'none' : reached ? 'ice' : 'blocked'); } };
    const wire = (p, k) => {
      p.onopen = () => { if (over || dead) return p.close(); p.send({ t: 'join', v: VER, name: myName, key }); };
      p.ondata = o => {
        if (dead) return;
        if (cur !== p) {
          if (over) return;
          if (o.t === 'no') { over = true; return end(WHY[o.why] ? o.why : 'full'); }
          if (o.t !== 'seat') return;
          over = true; cur = p; const first = !key; key = String(o.key); stop = heartbeat(p); first ? on.ready(cleanName(o.name)) : on.back(); return;
        }
        if (o.t === 'bye') return end('left');
        on.msg(o);
      };
      p.onclose = () => { if (dead) return; if (cur === p) { stop?.(); cur = null; began = Date.now(); on.drop(); setTimeout(() => !dead && !cur && attempt(), 400); } else lose(k, 'ice'); };
      mine.push(() => { if (cur !== p) p.close(); });
    };
    function viaPeer() {
      if (force) return lose('peer', 'down');
      const p = new Peer({ config: ICE }); let up = false; mine.push(() => { if (!cur || cur.relay || cur.box) p.destroy(); else offs.push(() => p.destroy()); });
      later(() => lose('peer', up ? 'ice' : 'down'), 9000);
      p.on('open', () => { if (over || dead || up) return; up = reached = true; wire(peerPipe(p.connect(ID(code), { reliable: true, serialization: 'raw' })), 'peer'); });
      p.on('error', e => lose('peer', e.type === 'peer-unavailable' ? 'none' : up ? 'ice' : 'down'));
    }
    let boxed = false;
    async function viaBox() {
      if (boxed || over || dead) return; boxed = true;
      try {
        const g = rid(9), k = await newKeys(); let sk = null, sent = false, rp = null, answer = null, line = Promise.resolve();
        const relay = () => { if (over || dead || rp || !sk) return; rp = boxPipe(bx, sk, { g }); wire(rp, 'box'); rp.up(); later(() => lose('box', 'ice'), 15000); };
        const bx = mailbox(code, async m => {
          if (m.to !== g || dead) return;
          if (m.r) { if (rp) line = line.then(() => rp.take(m)); return; }
          if (sk || over) { if (answer && !over) bx.post(answer); return; }
          try {
            sk = await shared(k.priv, m.k); found = true; later(relay, force === 'relay' ? 0 : 8000); if (force === 'relay') return;
            const pc = new RTCPeerConnection(ICE), p = rtcPipe(pc); p.box = true; wire(p, 'rtc'); pc.ondatachannel = e => p.use(e.channel);
            p.onclose = (f => () => { if (cur === p) f(); else relay(); })(p.onclose);
            await pc.setRemoteDescription(JSON.parse(await unlock(sk, m))); await pc.setLocalDescription(await pc.createAnswer());
            answer = { g, ...await lock(sk, JSON.stringify(await gathered(pc))) }; bx.post(answer);
          } catch { relay(); }
        }, () => { reached = true; if (!sent) { sent = true; let tries = 0; const knock = () => { if (over || dead || (sk && (answer || rp))) return; if (!sk && ++tries % 3 === 0) bx.again(); bx.post({ g, k: k.pub }); later(knock, 1800); }; knock(); later(() => { if (!sk) lose('box', 'none'); }, 14000); } });
        mine.push(() => bx.close());
        later(() => { if (!sent) lose('box', 'down'); }, 9000);
      } catch { lose('box', 'down'); }
    }
    viaPeer(); later(viaBox, 3000);
  }
  addEventListener('pagehide', close); attempt();
  return { send: o => cur?.send(o), close, get relay() { return !!cur?.relay; } };
}
export const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 8) || '친구';
