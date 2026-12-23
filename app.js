import { Dict, Match, BOTS, TIMES, HEARTS, DEFAULTS, cleanCfg, botWord, chosung, needText, isHangul } from './core.js?v=3';
import { host, guest, WHY, cleanName } from './link.js?v=3';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const stored = () => { try { return JSON.parse(localStorage.kkeutmal || '{}'); } catch { return {}; } };
const SV = Object.assign({ name: '', sound: true, bot: 'easy', cfg: DEFAULTS, rec: {} }, stored());
SV.cfg = cleanCfg(SV.cfg); if (!BOTS.some(b => b.id === SV.bot)) SV.bot = 'easy';
let acct = null; // PLAYVERSE 통합 계정
const save = () => { try { localStorage.kkeutmal = JSON.stringify(SV); } catch { } acct?.touch(); };
let G = null, net = null; // 지금 판, 친구와의 연결

// ---- 화면 크기: 휴대폰 자판이 올라오면 그만큼 줄인다 ----
const vv = window.visualViewport;
const fit = () => { document.documentElement.style.setProperty('--vh', (vv ? vv.height : innerHeight) + 'px'); scrollTo(0, 0); if (G) bottom(); };

// ---- 소리 ----
let AC = null;
const tone = (f, t = 0, d = .12, v = .12, type = 'triangle') => {
  if (!SV.sound || !AC) return;
  const n = AC.currentTime + t, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + .006); g.gain.exponentialRampToValueAtTime(.0001, n + d);
  o.connect(g).connect(AC.destination); o.start(n); o.stop(n + d + .02);
};
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
const sfx = {
  word: (n, other) => { for (let i = 1; i < n; i++) tone(SCALE[Math.min(8, i + (other ? 0 : 2))], (i - 1) * .07, .13); },
  no: () => tone(170, 0, .16, .05, 'square'),
  tick: () => tone(1250, 0, .05, .03, 'square'),
  turn: () => tone(880, .05, .1, .05),
  fail: () => { tone(330, 0, .2); tone(247, .16, .34); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .12, .28)),
  lose: () => [440, 370, 294].forEach((f, i) => tone(f, i * .18, .34)),
};
addEventListener('pointerdown', () => { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); }, { capture: true });

// ---- 사전 ----
let dict = null;
const dictReady = fetch('data/words.txt?v=1').then(r => { if (!r.ok) throw Error(r.status); return r.text(); })
  .then(t => { dict = new Dict(t); $('#homeinfo').textContent = `국어사전 단어 ${dict.size.toLocaleString()}개`; return dict; });
dictReady.catch(() => { $('#homeinfo').textContent = '사전을 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.'; });
const shards = new Map();
async function meaning(w) {
  const k = String(w.charCodeAt(0) % 400).padStart(3, '0');
  if (!shards.has(k)) shards.set(k, fetch(`data/def/${k}.json?v=1`).then(r => r.ok ? r.json() : {}).catch(() => { shards.delete(k); return {}; }));
  return (await shards.get(k))[w] || '';
}

// ---- 화면 옮기기 ----
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  if (id === 'ai') drawBots();
  if (id === 'ai' || id === 'room') drawCfg();
  if (id === 'friend') $('#myname').value = SV.name;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { if (b.dataset.go === 'friend') failJoin(); show(b.dataset.go); } });

function drawBots() {
  $('#bots').replaceChildren(...BOTS.map(b => {
    const r = SV.rec[b.id] || { w: 0, l: 0 }, e = el('button', 'bot'), d = el('div'), h = el('b', '', b.name);
    e.type = 'button'; e.setAttribute('role', 'radio'); e.setAttribute('aria-checked', SV.bot === b.id);
    h.append(el('em', '', b.tag)); d.append(h, el('p', '', b.text)); e.append(el('i', 'av op', b.stamp), d);
    if (r.w + r.l) e.append(el('span', 'rec', `${r.w}승 ${r.l}패`));
    e.onclick = () => { SV.bot = b.id; save(); drawBots(); };
    return e;
  }));
}
function drawCfg() {
  const locked = net?.role === 'guest', cfg = locked ? net.cfg : SV.cfg;
  const set = (k, v) => { SV.cfg[k] = v; save(); drawCfg(); if (net?.role === 'host') net.link.send({ t: 'cfg', cfg: SV.cfg }); };
  const row = (name, k, vals) => {
    const r = el('div', 'opt'), s = el('div', 'seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', name);
    for (const [v, t] of vals) { const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', cfg[k] === v); b.onclick = () => set(k, v); s.append(b); }
    r.append(el('span', '', name), s); return r;
  };
  for (const o of document.querySelectorAll('[data-cfg]')) {
    o.classList.toggle('lock', locked); o.inert = locked;
    o.replaceChildren(row('생각할 시간', 'time', TIMES.map(t => [t, t + '초'])), row('하트', 'hearts', HEARTS.map(h => [h, h + '개'])), row('한방 단어', 'killer', [['first', '처음만 금지'], ['never', '금지'], ['always', '허용']]));
  }
}

// ---- 단어가 쌓이는 자리 ----
const log = $('#log'), ink = by => by === G.me ? 'me' : 'op';
const bottom = () => { log.scrollTop = log.scrollHeight; };
function addLine(cls, ...kids) { const d = el('div', cls); d.append(...kids); log.insertBefore(d, $('#typing')); bottom(); return d; }
function wordText(w) { const b = el('b', '', w.slice(0, -1)); b.append(el('em', '', w[w.length - 1])); return b; } // 다음에 이을 글자를 굵게
const seed = s => addLine('start', `시작 글자 ‘${needText(s)}’`);
// 상대가 적고 있는 말
function ghost(t) {
  const p = $('#typing'), on = !!G && G.role !== 'local' && G.m.winner < 0 && G.m.turn !== G.me;
  p.hidden = !on; p.textContent = on ? t || '생각 중…' : ''; if (on) bottom();
}

// ---- 대전 ----
// role: ai 혼자 | local 한 기기 | host 방장 | guest 손님. 손님만 심판이 아니다
const now = () => Date.now();
const judge = () => G.role !== 'guest', myTurn = () => G.role === 'local' || G.m.turn === G.me;
const side = by => by === G.me ? 0 : 1, who = by => esc(G.m.names[by]) + ' 님';
function begin(role, names, me, cfg, bot) {
  G?.stop();
  const g = G = {
    role, me, bot, m: new Match(dict, cfg, names), hints: 3, start: Infinity, end: Infinity, paused: false, sent: false, dead: false, lastTick: 0, wait: [], noticeT: 0,
    later(f, ms) { g.wait.push(setTimeout(f, ms)); },
    stop() { g.dead = true; clearInterval(g.tm); clearTimeout(g.noticeT); g.wait.forEach(clearTimeout); },
  };
  const ty = el('div', 'op typing'); ty.id = 'typing'; ty.hidden = true; log.replaceChildren(ty); $('#word').value = ''; $('#notice').hidden = true; say('');
  show('game'); drawSound(); g.tm = setInterval(tick, 100);
}
function emit(ev) { apply(ev); if (G?.role === 'host') net.link.send({ t: 'ev', ev }); }
function arm(wait) { G.start = now() + wait; G.end = G.start + G.m.limit; G.lastTick = 0; G.sent = false; }
function apply(ev) {
  const m = G.m, inp = $('#word'); m.apply(ev);
  if (ev.t === 'begin') {
    seed(ev.need); arm(1500); notice(`<b>${esc(needText(ev.need))}</b><br>${who(ev.turn)}부터 시작해요`, 1500);
  } else if (ev.t === 'word') {
    sfx.word(ev.w.length, ev.by !== G.me); logWord(ev); arm(200);
  } else if (ev.t === 'fail') {
    sfx.fail(); const p = $('#p' + side(ev.by)); p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); logMiss(ev);
    const line = `${who(ev.by)}, ${ev.why === 'time' ? '시간이 다 됐어요' : ev.why === 'killer' ? '이을 말이 없어요. 한방 단어!' : '못 이었어요'}` + (ev.show ? `<br><b>${esc(ev.show)}</b>도 있었어요` : '');
    if (m.winner < 0) { seed(ev.need); arm(2800); say(''); notice(line, 2800); }
    else { notice(line, 2400); clearInterval(G.tm); G.later(over, 2200); }
  }
  // 상대가 적는 동안 미리 적어 둔 말은 지우지 않는다
  if (G.role === 'local' || ev.t !== 'word' || ev.by === G.me) inp.value = '';
  hud(); ghost(''); if (m.winner >= 0) return;
  if (ev.t === 'word' && myTurn() && G.role !== 'local') sfx.turn();
  // 이을 말이 하나도 없으면 시간을 다 쓰지 않고 바로 끝낸다
  if (ev.t === 'word' && !m.answer()) { const g = G, n = m.n; say(`한방! ‘${needText(m.need)}’(으)로 이을 말이 없어요`); if (judge()) g.later(() => { if (G === g && g.m.n === n && !g.paused) emit(g.m.failEv('killer')); }, 1800); return; }
  if (G.role === 'ai' && m.turn === 1) think();
}
function hud() {
  const m = G.m;
  for (const by of [0, 1]) {
    const p = $('#p' + side(by)), h = p.querySelector('.hearts'), hp = Math.max(0, m.hp[by]);
    p.classList.toggle('on', m.turn === by && m.winner < 0);
    p.querySelector('.av').textContent = by === 1 && G.bot ? G.bot.stamp : m.names[by][0]; p.querySelector('b').textContent = m.names[by];
    h.replaceChildren('♥'.repeat(hp), el('s', '', '♥'.repeat(m.cfg.hearts - hp))); h.setAttribute('aria-label', `하트 ${hp}개`);
  }
  const mine = myTurn() && m.winner < 0, name = m.names[m.turn];
  $('#need').textContent = needText(m.need); $('#dock').classList.toggle('off', !mine);
  $('#word').placeholder = mine ? (G.role === 'local' ? `${name} 님 차례` : '단어를 적으세요') : `${name} 님 차례예요`;
  $('#give').disabled = !mine; $('#hint').hidden = G.role !== 'ai'; $('#hint').disabled = !mine || !G.hints; $('#hint b').textContent = G.hints;
}
function notice(html, ms) { const n = $('#notice'); n.innerHTML = html; n.hidden = false; clearTimeout(G.noticeT); if (ms) G.noticeT = setTimeout(() => { n.hidden = true; }, ms); }
function say(t, ok) { const m = $('#msg'); m.textContent = t; m.classList.toggle('ok', !!ok); }
function logWord({ w, by }) {
  const t = el('span'); addLine(ink(by), wordText(w), t);
  meaning(w).then(d => { t.textContent = d; bottom(); });
}
function logMiss(ev) {
  const t = el('span'); addLine('miss', el('b', '', `${G.m.names[ev.by]} −♥`), t);
  if (ev.show) { t.textContent = ev.show; meaning(ev.show).then(d => { t.textContent = `${ev.show}: ${d}`; bottom(); }); }
}
function tick() {
  if (!G || G.dead || G.paused || G.m.winner >= 0 || G.start === Infinity) return;
  const t = now(), lim = G.m.limit, left = t < G.start ? lim : Math.max(0, G.end - t), c = $('#clock'), sec = Math.ceil(left / 1000), hurry = left <= 5000 && t >= G.start;
  c.style.setProperty('--p', left / lim); c.firstElementChild.textContent = sec; c.classList.toggle('hurry', hurry);
  if (hurry && sec !== G.lastTick && sec > 0) { G.lastTick = sec; if (myTurn()) sfx.tick(); }
  if (left > 0) return;
  if (G.role === 'guest') { if (myTurn() && !G.sent) { G.sent = true; net.link.send({ t: 'give', n: G.m.n, why: 'time' }); } return; }
  if (G.role === 'host' && G.m.turn === 1 && t < G.end + (net.link.relay ? 7000 : 2500)) return; // 친구 쪽은 전달되는 시간을 봐준다
  emit(G.m.failEv('time'));
}
function submit() {
  const inp = $('#word'), w = inp.value.trim().normalize('NFC');
  if (!G || G.m.winner >= 0 || !w) return;
  if (!myTurn()) return say('아직 상대 차례예요');
  if (now() < G.start - 400 || G.paused || G.sent) return;
  const no = G.m.check(w);
  if (no) {
    say(no); sfx.no(); inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); inp.select(); return;
  }
  say(''); inp.value = '';
  setTimeout(() => { if (inp.value && w.endsWith(inp.value)) inp.value = ''; }, 0); // 한글 조합이 끝나며 마지막 글자가 되살아나는 일을 막는다
  if (judge()) emit(G.m.wordEv(w)); else { G.sent = true; net.link.send({ t: 'w', n: G.m.n, w }); }
}
function give() {
  if (!G || !myTurn() || G.m.winner >= 0 || now() < G.start || G.paused || G.sent) return;
  say(''); if (judge()) emit(G.m.failEv('give')); else { G.sent = true; net.link.send({ t: 'give', n: G.m.n, why: 'give' }); }
}
async function hint() {
  if (!G || G.role !== 'ai' || !myTurn() || !G.hints || now() < G.start) return;
  const g = G, n = g.m.n, w = g.m.answer(); $('#word').focus();
  if (!w) return say('이을 수 있는 말이 남아 있지 않아요');
  g.hints--; hud(); const d = await meaning(w);
  if (G === g && g.m.n === n) say(`${chosung(w)} · ${d.replaceAll(w, '○'.repeat(w.length))}`, true);
}
// AI 가 생각하고, 한 글자씩 적는다
function think() {
  const g = G, n = g.m.n, w = botWord(g.m, g.bot), lim = g.m.limit, [a, b] = g.bot.think, wait = Math.max(0, g.start - now());
  const ok = () => G === g && !g.dead && g.m.n === n;
  if (!w) return g.later(() => ok() && emit(g.m.failEv('give')), wait + Math.min(lim * .6, 5000));
  const t = wait + Math.min(lim * .5, a + Math.random() * (b - a));
  for (let i = 1; i <= w.length; i++) g.later(() => ok() && ghost(w.slice(0, i)), t + i * 120);
  g.later(() => ok() && emit(g.m.wordEv(w)), t + w.length * 120 + 260);
}
function over() {
  const m = G.m, words = m.hist.filter(h => h.w), good = G.role === 'local' || m.winner === G.me, long = words.reduce((a, h) => h.w.length > a.length ? h.w : a, '');
  let run = 0, best = 0; for (const h of m.hist) if (h.w) best = Math.max(best, ++run); else run = 0;
  if (G.role === 'ai') { const r = SV.rec[G.bot.id] ||= { w: 0, l: 0 }; good ? r.w++ : r.l++; save(); }
  const v = $('#verdict'); v.textContent = G.role === 'local' ? `${m.names[m.winner]} 님 승리` : good ? '이겼어요!' : '졌어요';
  v.className = 'verdict ' + (G.role === 'local' ? ink(m.winner) === 'me' ? 'win' : 'lose' : good ? 'win' : 'lose'); (good ? sfx.win : sfx.lose)();
  $('#oversub').textContent = G.role === 'ai' ? `${G.bot.name}(${G.bot.tag}) 상대 ${SV.rec[G.bot.id].w}승 ${SV.rec[G.bot.id].l}패` : `남은 하트 ${m.names[0]} ${m.hp[0]} : ${m.hp[1]} ${m.names[1]}`;
  $('#stats').replaceChildren(...[['이은 단어', words.length + '개'], ['가장 길게 이은 것', best + '번'], ['가장 긴 말', long || '없음']].map(([a, b]) => { const d = el('div'); d.append(el('dt', '', a), el('dd', '', b)); return d; }));
  $('#fulllog').replaceChildren(...[...$('#log').children].filter(c => c.id !== 'typing').map(c => c.cloneNode(true)));
  $('#again').disabled = false; $('#againinfo').textContent = net?.again[1 - G.me] ? `${net.friend} 님이 한 판 더 하고 싶어 해요` : ''; $('#word').blur(); show('over'); $('#over').scrollTop = 0;
}
function newGame() { emit(G.m.beginEv(Math.random() * 2 | 0)); $('#word').focus(); }

$('#dock').addEventListener('submit', e => { e.preventDefault(); submit(); $('#word').focus(); });
let tyT = 0, tyLast = '';
$('#word').addEventListener('input', e => {
  if (!G || G.m.winner >= 0 || !myTurn() || G.sent) return;
  const t = e.target.value.trim(); if (t) say('');
  if (net && !net.link.relay && !tyT) tyT = setTimeout(() => { // 적는 모습을 친구에게도 보여 준다
    tyT = 0; const v = $('#word').value.trim().slice(0, 12); if (net && G && G.m.turn === G.me && v !== tyLast) { tyLast = v; net.link.send({ t: 'ty', s: v, n: G.m.n }); }
  }, 120);
});
$('#give').onclick = () => { give(); $('#word').focus(); };
$('#hint').onclick = hint;
log.addEventListener('click', e => { if (!e.target.closest('button')) $('#word').focus(); });
const drawSound = () => { $('#snd').textContent = SV.sound ? '소리 켜짐' : '소리 꺼짐'; $('#snd').setAttribute('aria-pressed', SV.sound); };
$('#snd').onclick = () => { SV.sound = !SV.sound; save(); drawSound(); };
let quitT = 0;
$('#quit').onclick = () => {
  const b = $('#quit'), off = () => { clearTimeout(quitT); quitT = 0; b.textContent = '나가기'; };
  if (quitT) { off(); return leave(); }
  b.textContent = '정말 나갈까요?'; quitT = setTimeout(off, 2500);
};
function leave() { const r = G?.role, n = net; G?.stop(); G = null; net = null; n?.link.close(); failJoin(); show(r === 'ai' ? 'ai' : 'friend'); }
$('#leave').onclick = leave;
$('#again').onclick = () => {
  if (G.role === 'ai') return startAi();
  if (G.role === 'local') return startLocal();
  $('#again').disabled = true; net.again[G.me] = true; net.link.send({ t: 'again' }); $('#againinfo').textContent = '친구의 대답을 기다리는 중…'; rematch();
};
function rematch() { if (net?.role === 'host' && net.again[0] && net.again[1]) startHost(); }

// ---- 시작하는 길 ----
async function needDict(btn) {
  if (dict) return true; const t = btn.textContent; btn.disabled = true; btn.textContent = '사전을 펴는 중…';
  try { await dictReady; return true; } catch { show('home'); return false; } finally { btn.disabled = false; btn.textContent = t; }
}
function startAi() { const b = BOTS.find(b => b.id === SV.bot); begin('ai', [SV.name || '나', b.name], 0, SV.cfg, b); newGame(); }
function startLocal() { begin('local', ['파랑', '빨강'], 0, SV.cfg); newGame(); }
$('#aistart').onclick = async e => { if (await needDict(e.target)) startAi(); };
$('#local').onclick = async e => { if (await needDict(e.target)) startLocal(); };
$('#myname').addEventListener('input', e => { SV.name = e.target.value.trim().slice(0, 8); save(); });
$('#code').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
const myName = () => SV.name ? cleanName(SV.name) : '손님' + (10 + Math.random() * 90 | 0);

function seat(i, n) { const s = $('#seat' + i); s.textContent = n ? n[0] : '?'; s.className = 'av ' + (n ? (i ? 'op' : 'me') : 'wait'); $('#seatn' + i).textContent = n || '기다리는 중'; }
const status = t => { $('#roomstatus').textContent = t; };
function room(title, friend) { $('#roomtitle').textContent = title; seat(0, net.name); seat(1, friend); $('#codebox').hidden = $('#roomstart').hidden = net.role === 'guest'; $('#roomstart').disabled = !friend; show('room'); }
function failJoin(why) { const p = $('#joinerr'); p.textContent = why ? WHY[why] : ''; p.className = 'status err'; }
function pause(t) { if (!G || G.m.winner >= 0) return; G.paused = true; notice(esc(t)); }
function resume() { if (!G?.paused) return; G.paused = false; $('#notice').hidden = true; arm(800); }
// 친구가 떠났을 때: 하던 판은 접는다. 방장은 같은 번호로 다시 기다린다
function lost(why) {
  const n = net; G?.stop(); G = null; n.again = [false, false];
  if (n.role === 'host') { room('방 만들기', ''); status(WHY[why] + ' 같은 번호로 다시 들어올 수 있어요.'); } else { net = null; show('friend'); failJoin(why); }
}

$('#mkroom').onclick = async e => {
  if (!await needDict(e.target)) return;
  const n = net = { role: 'host', name: myName(), friend: '', again: [false, false], code: '' };
  $('#roomcode').textContent = '····'; $('#share').disabled = true; room('방 만들기', ''); status('방을 여는 중…');
  n.link = host(n.name, {
    code: c => { n.code = c; $('#roomcode').textContent = c; $('#share').disabled = false; if (!n.friend) status('친구가 들어오면 시작할 수 있어요'); },
    join: f => { n.friend = f; seat(1, f); status(`${f} 님이 들어왔어요`); sfx.turn(); $('#roomstart').disabled = false; n.link.send({ t: 'cfg', cfg: SV.cfg }); },
    drop: () => { if (G) pause('친구 연결이 끊겼어요. 다시 이어지기를 기다리는 중…'); else { status('친구 연결이 끊겼어요. 기다리는 중…'); $('#roomstart').disabled = true; } },
    back: () => { if (G) { resume(); n.link.send({ t: 'sync', st: G.m.save() }); } else { status(`${n.friend} 님이 들어왔어요`); $('#roomstart').disabled = false; n.link.send({ t: 'cfg', cfg: SV.cfg }); } },
    gone: why => { n.friend = ''; lost(why); },
    fail: why => { net = null; show('friend'); failJoin(why); },
    msg: o => {
      if (o.t === 'again') { n.again[1] = true; if (G && !n.again[0]) $('#againinfo').textContent = `${n.friend} 님이 한 판 더 하고 싶어 해요`; return rematch(); }
      if (o.t === 'sync?' && G) return n.link.send({ t: 'sync', st: G.m.save() });
      if (!G || G.paused || G.m.turn !== 1 || G.m.winner >= 0 || o.n !== G.m.n) return;
      if (o.t === 'ty') ghost(String(o.s || '').slice(0, 12));
      else if (o.t === 'give') emit(G.m.failEv(o.why === 'time' ? 'time' : 'give'));
      else if (o.t === 'w') { const w = String(o.w || ''), no = G.m.check(w); if (no) n.link.send({ t: 'nope', n: G.m.n, why: no }); else emit(G.m.wordEv(w)); }
    },
  });
};
function startHost() { const n = net; n.again = [false, false]; begin('host', [n.name, n.friend], 0, SV.cfg); n.link.send({ t: 'go', names: [n.name, n.friend], cfg: SV.cfg }); newGame(); }
$('#roomstart').onclick = startHost;
$('#roomback').onclick = () => { const n = net; net = null; n?.link.close(); failJoin(); show('friend'); };
$('#share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${net.code}`;
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: '끝말잇기', text: `끝말잇기 한 판! 방 번호 ${net.code}`, url }); } catch { } return; }
  try { await navigator.clipboard.writeText(url); status('링크를 복사했어요. 친구에게 붙여 넣어 보내세요'); } catch { status(url); }
};
$('#joinform').addEventListener('submit', async e => {
  e.preventDefault(); const code = $('#code').value;
  if (!/^\d{4}$/.test(code)) { $('#joinerr').textContent = '네 자리 번호를 적어 주세요'; return $('#code').focus(); }
  failJoin(); if (!await needDict($('#joinform .btn'))) return;
  const n = net = { role: 'guest', name: myName(), friend: '', cfg: SV.cfg, again: [false, false], code }; room(`${code}번 방`, ''); status('방을 찾는 중…');
  n.link = guest(code, n.name, {
    ready: f => { n.friend = f; seat(1, f); status('방장이 시작하기를 기다리는 중'); sfx.turn(); },
    drop: () => { if (G) pause('연결이 끊겼어요. 다시 잇는 중…'); else status('연결이 끊겼어요. 다시 잇는 중…'); },
    back: () => { if (G) resume(); else status('방장이 시작하기를 기다리는 중'); },
    fail: why => { if (net === n) lost(why); },
    msg: o => {
      if (o.t === 'cfg') { n.cfg = cleanCfg(o.cfg); if (!G) drawCfg(); }
      else if (o.t === 'go') { n.again = [false, false]; begin('guest', [cleanName(o.names?.[0]), cleanName(o.names?.[1])], 1, o.cfg); $('#word').focus(); }
      else if (o.t === 'ev' && G && o.ev) { if (o.ev.n <= G.m.n) return; if (o.ev.n !== G.m.n + 1) return n.link.send({ t: 'sync?' }); if (validEv(o.ev)) apply(o.ev); }
      else if (o.t === 'sync' && o.st) resync(o.st);
      else if (o.t === 'nope' && G && o.n === G.m.n) { G.sent = false; say(String(o.why)); sfx.no(); }
      else if (o.t === 'ty' && G && o.n === G.m.n && !myTurn()) ghost(String(o.s || '').slice(0, 12));
      else if (o.t === 'again') { n.again[0] = true; if (!n.again[1]) $('#againinfo').textContent = `${n.friend} 님이 한 판 더 하고 싶어 해요`; }
    },
  });
});
const oneSyl = s => typeof s === 'string' && s.length === 1 && isHangul(s), okBy = b => b === 0 || b === 1, okWord = w => typeof w === 'string' && w.length > 1 && w.length < 40 && isHangul(w);
const validEv = e => e.t === 'begin' ? okBy(e.turn) && oneSyl(e.need) : e.t === 'word' ? okBy(e.by) && okWord(e.w) : e.t === 'fail' && okBy(e.by) && oneSyl(e.need) && (!e.show || okWord(e.show));
// 다시 이어졌을 때 방장의 판을 그대로 받아 다시 그린다
function resync(st) {
  if (G && G.m.n === st.n) { if (G.m.winner < 0) arm(300); return; }
  if (!Array.isArray(st.hist) || !oneSyl(st.need) || !okBy(st.turn) || !Array.isArray(st.hp)) return;
  begin('guest', [cleanName(st.names?.[0]), cleanName(st.names?.[1])], 1, st.cfg);
  const hist = st.hist.filter(h => h && (h.w ? okWord(h.w) && okBy(h.by) : oneSyl(h.need) || okBy(h.fail)));
  G.m = Match.load(dict, { ...st, names: G.m.names, hp: [+st.hp[0] || 0, +st.hp[1] || 0], hist });
  for (const h of hist) if (h.w) logWord(h); else { if (okBy(h.fail)) logMiss({ by: h.fail, show: okWord(h.show) ? h.show : '' }); if (oneSyl(h.need)) seed(h.need); }
  hud(); ghost(''); if (G.m.winner >= 0) over(); else { arm(600); $('#word').focus(); }
}

// ---- 켜질 때 ----
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', () => scrollTo(0, 0)); addEventListener('resize', fit); fit();
const q = new URLSearchParams(location.search), inv = q.get('room');
if (/^\d{4}$/.test(inv || '')) {
  show('friend'); $('#code').value = inv; $('#joinerr').textContent = '이름을 적고 ‘들어가기’를 누르세요'; $('#joinerr').className = 'status';
  q.delete('room'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); (SV.name ? $('#joinform .btn') : $('#myname')).focus();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.KK = { get G() { return G; }, get net() { return net; }, get dict() { return dict; }, SV, BOTS }; // 시험용 손잡이

// ---- PLAYVERSE 통합 계정: 이름, 설정, AI 전적을 계정에 저장한다 ----
{
  const put = d => {
    Object.assign(SV, { name: '', sound: true, bot: 'easy', rec: {} }, d); SV.cfg = cleanCfg(d.cfg || DEFAULTS);
    if (!BOTS.some(b => b.id === SV.bot)) SV.bot = 'easy';
    try { localStorage.kkeutmal = JSON.stringify(SV); } catch { }
    $('#myname').value = SV.name; drawBots(); drawSound(); if (!net) drawCfg();
  };
  const sum = d => { const r = Object.values(d.rec || {}); return `AI 상대 ${r.reduce((a, x) => a + x.w, 0)}승 ${r.reduce((a, x) => a + x.l, 0)}패`; };
  const fill = () => { if (PV.user && !SV.name) { SV.name = PV.user.id.slice(0, 8); $('#myname').value = SV.name; save(); } };
  const s = document.createElement('script');
  s.src = (/^(jaycestart\.github\.io|localhost|127\.0\.0\.1)$/.test(location.hostname)?'':'https://jaycestart.github.io')+'/playverse/account.js?v=1';
  s.onload = () => {
    PV.pillWhen(() => !$('#home').hidden, 'background:#fff;color:#333;border-color:#ccc');
    acct = PV.sync('kkeutmal', { name: '끝말잇기', get: () => SV, set: d => { put(d); fill(); }, played: d => Object.keys(d.rec || {}).length > 0, sum, reset: () => put({}) });
    PV.on(fill);
  };
  document.head.append(s);
}
