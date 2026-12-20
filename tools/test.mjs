import fs from 'fs'; import assert from 'assert';
import { Dict, Match, BOTS, botWord, dueum, starts, chosung, DEFAULTS } from '../core.js';
let t = performance.now();
const d = new Dict(fs.readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));
console.log('단어', d.size, '읽기', (performance.now() - t | 0) + 'ms');
for (const [a, b] of [['력', '역'], ['락', '낙'], ['녀', '여'], ['리', '이'], ['로', '노'], ['니', '이'], ['나', '나'], ['가', '가'], ['렬', '열'], ['뉴', '유'], ['래', '내'], ['례', '예']]) assert.equal(dueum(a), b, a);
assert.equal(chosung('기차'), 'ㄱㅊ');
const m = new Match(d, DEFAULTS, ['가', '나']); m.apply({ t: 'begin', n: 1, turn: 0, need: '기' });
assert.match(m.check('사과'), /시작/); assert.match(m.check('기기기기'), /사전/); assert.match(m.check('기'), /두 글자/); assert.match(m.check('abc'), /한글/);
assert.match(m.check('기쁨'), /첫 단어/); assert.equal(m.check('기차'), null);
m.apply(m.wordEv('기차')); assert.equal(m.turn, 1); m.need = '기'; assert.equal(m.check('기쁨'), null); m.cfg.killer = 'never'; assert.match(m.check('기쁨'), /쓸 수 없/); m.cfg.killer = 'always'; m.chain = 0; assert.equal(m.check('기쁨'), null); m.cfg.killer = 'first'; assert.match(m.check('기쁨'), /첫/); m.chain = 1; m.need = '차'; assert.equal(m.need, '차'); m.apply(m.wordEv('차력')); assert.equal(m.check('역사'), null); m.apply(m.wordEv('역사'));
assert.equal(m.turn, 1); m.apply(m.failEv('time')); assert.equal(m.hp[1], 2); assert.equal(m.turn, 1); assert.match((m.need = '기', m.check('기차')), /이미/);
const c = Match.load(d, JSON.parse(JSON.stringify(m.save()))); assert.deepEqual(c.save(), m.save()); assert(c.used.has('역사'));
const killers = [...d.level.keys()].filter(w => d.isKiller(w)); console.log('한방 단어', killers.length, killers.filter(w => d.level.get(w) > 0 && d.level.get(w) < 5).slice(0, 40).join(' '));
// 봇끼리: 모든 수가 규칙에 맞는지, 실력 차이가 나는지
for (const nk of ['first', 'never', 'always']) for (const [a, b] of [[0, 1], [1, 2], [2, 3], [0, 3], [3, 3]]) {
  let win = 0, words = 0, slow = 0; const N = 40;
  for (let i = 0; i < N; i++) {
    const g = new Match(d, { ...DEFAULTS, killer: nk }, ['', '']); g.apply(g.beginEv(i % 2));
    while (g.winner < 0) { const s = performance.now(), w = botWord(g, BOTS[[a, b][g.turn]]); slow = Math.max(slow, performance.now() - s); if (w) { assert.equal(g.check(w), null, w); g.apply(g.wordEv(w)); } else g.apply(g.failEv('give')); if (g.hist.length > 4000) break; }
    win += g.winner === 1; words += g.used.size;
  }
  console.log(nk, BOTS[a].name, 'vs', BOTS[b].name, '뒤쪽 승률', (win / N * 100 | 0) + '%', '평균 단어', words / N | 0, '가장 느린 수', (slow | 0) + 'ms');
}
// 예시 대화
for (const b of BOTS) { const g = new Match(d, DEFAULTS, ['', '']); g.apply(g.beginEv(0)); const o = [g.need]; for (let i = 0; i < 14; i++) { const w = botWord(g, b); if (!w) break; o.push(w); g.apply(g.wordEv(w)); } console.log(b.name, o.join(' ')); }
console.log('통과');
