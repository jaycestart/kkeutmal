// 규칙 · 사전 · AI. 화면과 상관없는 부분이라 node 로도 시험할 수 있다 (npm test)

// ---- 글자 ----
const BASE = 0xac00, IOT = new Set([2, 3, 6, 7, 12, 17, 20]); // ㅑ ㅒ ㅕ ㅖ ㅛ ㅠ ㅣ
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export const isHangul = s => /^[가-힣]+$/.test(s);
export const chosung = w => [...w].map(c => CHO[(c.charCodeAt(0) - BASE) / 588 | 0]).join('');

// 두음법칙: 력→역, 락→낙, 녀→여. 바뀔 것이 없으면 그대로
export function dueum(s) {
  const n = s.charCodeAt(0) - BASE, c = n / 588 | 0, v = (n % 588) / 28 | 0;
  let to = c;
  if (c === 5) to = IOT.has(v) ? 11 : 2;
  else if (c === 2 && IOT.has(v)) to = 11;
  return to === c ? s : String.fromCharCode(BASE + to * 588 + n % 588);
}
export const starts = s => { const d = dueum(s); return d === s ? [s] : [s, d]; };
export const needText = s => starts(s).join('·');

// ---- 사전 ----
export class Dict {
  constructor(text) {
    this.level = new Map();  // 단어 → 등급
    this.by = new Map();     // 첫 글자 → 단어들
    for (const line of text.split('\n')) {
      const a = line[0], list = [];
      for (const m of line.slice(2).matchAll(/([^\d]+)(\d)/g)) { const w = a + m[1]; list.push(w); this.level.set(w, +m[2]); }
      if (list.length) this.by.set(a, list);
    }
    this.memo = new Map();
  }
  get size() { return this.level.size; }
  has(w) { return this.level.has(w); }
  // 이 글자로 이을 수 있는 단어 수 { all 전부, easy 흔한 말 }
  count(s) {
    let r = this.memo.get(s);
    if (!r) {
      r = { all: 0, easy: 0 };
      for (const a of starts(s)) for (const w of this.by.get(a) || []) { r.all++; const l = this.level.get(w); if (l > 0 && l < 5) r.easy++; }
      this.memo.set(s, r);
    }
    return r;
  }
  isKiller(w) { return this.count(w[w.length - 1]).all === 0; } // 한방 단어
  *open(s, used, noKiller) {
    for (const a of starts(s)) for (const w of this.by.get(a) || []) if (!used.has(w) && !(noKiller && this.isKiller(w))) yield w;
  }
  startSyllable(rnd = Math.random) {
    this.pool ||= [...this.by.keys()].filter(s => dueum(s) === s && this.count(s).easy >= 60);
    return this.pool[rnd() * this.pool.length | 0];
  }
}

// ---- 한 판 ----
// 사건(ev)만 주고받으면 두 화면이 똑같이 흘러간다. 심판(방장·혼자 하기)만 사건을 만든다.
export const TIMES = [10, 15, 20, 30], HEARTS = [1, 3, 5], KILLERS = ['first', 'never', 'always'];
// killer 한방 단어: first 첫 단어에서만 금지, never 늘 금지, always 늘 허용
export const DEFAULTS = { time: 15, hearts: 3, killer: 'first' };
export const cleanCfg = c => ({ time: TIMES.includes(c?.time) ? c.time : 15, hearts: HEARTS.includes(c?.hearts) ? c.hearts : 3, killer: KILLERS.includes(c?.killer) ? c.killer : 'first' });

export class Match {
  constructor(dict, cfg, names) {
    this.dict = dict; this.cfg = cleanCfg(cfg); this.names = names;
    this.hp = [this.cfg.hearts, this.cfg.hearts];
    this.turn = 0; this.need = ''; this.used = new Set(); this.hist = []; this.chain = 0; this.n = 0; this.winner = -1;
  }
  // 열 단어마다 1초씩 빨라지고 5초 밑으로는 안 내려간다
  get limit() { return Math.max(5, this.cfg.time - Math.floor(this.chain / 10)) * 1000; }
  get ban() { return this.cfg.killer === 'never' || (this.cfg.killer === 'first' && this.chain === 0); } // 지금 한방 단어가 막혀 있나
  check(w) {
    if (!w) return '단어를 적어 주세요';
    if (!isHangul(w)) return '한글로만 적어 주세요';
    if (!starts(this.need).includes(w[0])) return `‘${needText(this.need)}’(으)로 시작해야 해요`;
    if (w.length < 2) return '두 글자 이상이어야 해요';
    if (this.used.has(w)) return '이미 나온 단어예요';
    if (!this.dict.has(w)) return '사전에 없는 단어예요';
    if (this.ban && this.dict.isKiller(w)) return this.cfg.killer === 'first' ? '한방 단어는 첫 단어로 쓸 수 없어요' : '한방 단어는 쓸 수 없어요';
    return null;
  }
  answer() { // 못 이었을 때 보여 줄 말. 쉬운 말부터
    let best = '', bl = 99;
    for (const w of this.dict.open(this.need, this.used, this.ban)) {
      const l = this.dict.level.get(w), r = (l === 0 ? 6 : l) + w.length * .1;
      if (r < bl) { bl = r; best = w; }
    }
    return best;
  }
  beginEv(turn) { return { t: 'begin', n: 1, turn, need: this.dict.startSyllable() }; }
  wordEv(w) { return { t: 'word', n: this.n + 1, by: this.turn, w }; }
  failEv(why) { return { t: 'fail', n: this.n + 1, by: this.turn, why, show: this.answer(), need: this.dict.startSyllable() }; }
  apply(ev) {
    this.n = ev.n;
    if (ev.t === 'begin') { this.turn = ev.turn; this.need = ev.need; this.hist.push({ need: ev.need }); }
    else if (ev.t === 'word') {
      this.used.add(ev.w); this.hist.push({ w: ev.w, by: ev.by }); this.chain++;
      this.need = ev.w[ev.w.length - 1]; this.turn = 1 - ev.by;
    } else if (ev.t === 'fail') {
      this.hp[ev.by]--; this.chain = 0; this.turn = ev.by;
      if (this.hp[ev.by] <= 0) { this.winner = 1 - ev.by; this.hist.push({ fail: ev.by, show: ev.show }); }
      else { this.need = ev.need; this.hist.push({ fail: ev.by, show: ev.show, need: ev.need }); }
    }
  }
  save() { const { cfg, names, hp, turn, need, hist, chain, n, winner } = this; return { cfg, names, hp, turn, need, hist, chain, n, winner }; }
  static load(dict, s) {
    const m = new Match(dict, s.cfg, s.names);
    Object.assign(m, { hp: s.hp, turn: s.turn, need: s.need, hist: s.hist, chain: s.chain, n: s.n, winner: s.winner });
    for (const h of m.hist) if (h.w) m.used.add(h.w);
    return m;
  }
}

// ---- AI ----
// slip: 깜빡할 확률(처음, 이어질수록 더해지는 값), leave: 상대에게 흔한 말을 이만큼은 남겨 준다
export const BOTS = [
  { id: 'easy', name: '새싹', stamp: '싹', tag: '쉬움', text: '쉬운 말만 알고, 가끔 깜빡해요', slip: [.04, .012], leave: 25, hold: 99, think: [1500, 3800] },
  { id: 'normal', name: '글벗', stamp: '벗', tag: '보통', text: '일상에서 쓰는 말을 두루 알아요', slip: [.01, .005], leave: 8, hold: 12, think: [1300, 3400] },
  { id: 'hard', name: '책벌레', stamp: '책', tag: '어려움', text: '어려운 말도 알고, 까다로운 글자를 노려요', slip: [0, .002], leave: 0, hold: 8, think: [1100, 2800] },
  { id: 'master', name: '국어왕', stamp: '왕', tag: '고수', text: '사전을 통째로 외웠고, 빈틈을 주지 않아요', slip: [0, 0], leave: 0, hold: 5, think: [800, 2000] },
];
const hash = w => { let h = 7; for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h ^ h >>> 13) % 100; };
export function botWord(match, bot, rnd = Math.random) {
  const { dict, used, cfg, need, chain, ban } = match;
  if (chain > 1 && rnd() < bot.slip[0] + bot.slip[1] * chain) return null;
  const knows = w => {
    const l = dict.level.get(w);
    if (l === 9) return false;
    if (bot.id === 'easy') return l === 1 || l === 2 || (l === 3 && hash(w) < 25);
    if (bot.id === 'normal') return l > 0;
    if (bot.id === 'hard') return l > 0 || hash(w) < 35;
    return true;
  };
  let list = [...dict.open(need, used, ban)].filter(knows);
  if (!list.length) return null;
  // 시작하자마자 끝나지 않게, 초반에는 다른 말이 있으면 한방 단어를 아낀다
  if (chain < bot.hold) { const soft = list.filter(w => !dict.isKiller(w)); if (soft.length) list = soft; }
  const last = w => w[w.length - 1], pick = a => a[rnd() * a.length | 0];
  if (bot.leave) {
    const kind = list.filter(w => dict.count(last(w)).easy >= bot.leave);
    const pool = kind.length ? kind : list, common = pool.filter(w => dict.level.get(w) <= 2);
    return pick(common.length && rnd() < .7 ? common : pool);
  }
  // 책벌레는 몇 개만 떠올려 그중 까다로운 것을, 국어왕은 전부 견주어 고른다
  let cand = list;
  if (bot.id === 'hard') cand = Array.from({ length: 6 }, () => pick(list));
  const room = w => { used.add(w); let k = 0; for (const _ of dict.open(last(w), used, cfg.killer === 'never')) if (++k > 400) break; used.delete(w); return k; };
  cand = cand.map(w => [w, dict.count(last(w)).all]).sort((a, b) => a[1] - b[1]).slice(0, 40).map(([w]) => [w, room(w)]).sort((a, b) => a[1] - b[1]);
  const near = cand.filter(c => c[1] <= cand[0][1] + 2);
  return pick(near)[0];
}
