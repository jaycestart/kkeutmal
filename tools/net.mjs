// 크롬 두 화면으로 친구 대전을 끝까지 해 본다. node tools/net.mjs <출력폴더> [direct|box|relay] [주소]
import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path'; import os from 'os';
const [, , out, mode = 'direct', url = 'http://localhost:8799/'] = process.argv, wait = ms => new Promise(r => setTimeout(r, ms));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kknet-')), ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--mute-audio', '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = await new Promise((res, rej) => { let b = ''; ch.stderr.on('data', d => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) res(m[0]); }); setTimeout(() => rej('chrome timeout'), 20000); }), port = new URL(ws).port;
async function page(i, w, h, u) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), s = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => s.onopen = r); let id = 0; const P = {};
  s.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { P[m.id]?.(m); delete P[m.id]; } else if (m.method === 'Runtime.exceptionThrown') { bad++; console.log(`[${i} 오류]`, m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); } };
  const cmd = (method, params = {}) => new Promise(r => { const n = ++id; P[n] = r; s.send(JSON.stringify({ id: n, method, params })); });
  const ev = async x => { const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { bad++; console.log(`[${i} eval]`, r.result.exceptionDetails.exception?.description); } return r.result?.result?.value; };
  const shot = async n => { await cmd('Page.bringToFront'); await wait(700); const r = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, n + '.jpg'), Buffer.from(r.result.data, 'base64')); };
  await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await cmd('Page.navigate', { url: u });
  const q = (sel) => ev(`return document.querySelector('${sel}').textContent`), until = async (x, ms, what) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev('return !!(' + x + ')')) return Date.now() - t0; await wait(150); } bad++; console.log(`[${i}] 기다리다 포기:`, what || x, '|', await q('#roomstatus'), '|', await q('#joinerr')); return -1; };
  await until(`document.querySelector('#homeinfo')?.textContent.includes('개')`, 15000);
  return { ev, cmd, shot, until, q };
}
let bad = 0; const net = mode === 'direct' ? '' : '&net=' + mode, T = x => ['#verdict', '#oversub'].map(s => x.q(s));
// 사람 대신 화면에 글을 적고 보낸다. 사전은 페이지가 쓰는 것을 그대로 읽는다
const PLAY = `const {Dict,Match,botWord,BOTS}=await import('./core.js?v=1');const d=window.__d||=new Dict(await (await fetch('data/words.txt?v=1')).text());window.__used||=new Set();
 const i=document.querySelector('#word'),dock=document.querySelector('#dock');if(document.querySelector('#game').hidden||dock.classList.contains('off'))return'';
 const used=new Set([...document.querySelectorAll('#log .me b,#log .op b')].map(b=>b.textContent)),need=document.querySelector('#need').textContent.split('·')[0];
 const m=new Match(d,{},['a','b']);m.need=need;m.used=used;const w=botWord(m,BOTS[1],()=>.3+Math.random()*.6)||m.answer();i.value=w;i.dispatchEvent(new Event('input'));await new Promise(r=>setTimeout(r,250));dock.requestSubmit();return w`;
try {
  const a = await page('방장', 1100, 760, url + '?x=1' + net); await a.ev(`document.querySelector('[data-go=friend]').click();const n=document.querySelector('#myname');n.value='하늘';n.dispatchEvent(new Event('input'));document.querySelector('#mkroom').click()`);
  console.log('방 열림', await a.until(`/^\\d{4}$/.test(document.querySelector('#roomcode').textContent)`, 30000) + 'ms'); const code = await a.q('#roomcode');
  const b = await page('손님', 390, 780, `${url}?room=${code}${net}`); await b.shot(mode + '-1-초대'); await b.ev(`const n=document.querySelector('#myname');n.value='바다';n.dispatchEvent(new Event('input'));document.querySelector('#joinform').requestSubmit()`);
  console.log('들어감', await b.until(`document.querySelector('#seatn1').textContent==='하늘'`, 45000) + 'ms', '방장이 본 이름', await a.q('#seatn1')); await a.until(`!document.querySelector('#roomstart').disabled`, 8000); await a.shot(mode + '-2-방'); if (bad) throw '들어가기 실패';
  await a.ev(`document.querySelector('#roomstart').click()`); await b.until(`!document.querySelector('#game').hidden`, 10000); await wait(1700);
  const turn = async n => { for (let k = 0, f = 0; k < n && f < 120; f++) { for (const x of [a, b]) if (await x.ev(PLAY)) k++; await wait(mode === 'relay' ? 700 : 250); } };
  const same = async t => { const w = `return [...document.querySelectorAll('#log b')].map(b=>b.textContent).join(' ')+'|'+document.querySelector('#need').textContent+'|'+[...document.querySelectorAll('.hearts')].map(h=>h.textContent.length)`; await wait(mode === 'relay' ? 1500 : 500); const [x, y] = [await a.ev(w), await b.ev(w)]; if (x.split('|')[0] !== y.split('|')[0] || x.split('|')[1] !== y.split('|')[1]) { bad++; console.log('두 화면이 다름!', x, '\n', y); } else console.log(t, '두 화면 같음:', x.split('|')[0].split(' ').length, '줄'); };
  await turn(mode === 'relay' ? 5 : 10); await same('이어가기'); await a.shot(mode + '-3-방장'); await b.shot(mode + '-4-손님');
  if (mode !== 'relay') { // 잠깐 인터넷이 끊긴 척
    await b.ev(`window.__oldWS=1`); await b.cmd('Page.setWebLifecycleState', { state: 'frozen' }).catch(() => { }); await wait(19000); console.log('방장 알림:', await a.q('#notice'));
    await b.cmd('Page.setWebLifecycleState', { state: 'active' }); await a.until(`document.querySelector('#notice').hidden`, 25000, '다시 이어짐'); await wait(1500); await turn(3); await same('다시 이은 뒤');
  }
  const G = `return document.querySelector('#over').hidden`; let t0 = Date.now(); while ((await a.ev(G) || await b.ev(G)) && Date.now() - t0 < 90000) { for (const x of [a, b]) await x.ev(`if(!document.querySelector('#dock').classList.contains('off')&&!document.querySelector('#game').hidden)document.querySelector('#give').click()`); await wait(400); }
  console.log('결과', await Promise.all(T(a)), await Promise.all(T(b))); await b.shot(mode + '-5-결과');
  await b.ev(`document.querySelector('#again').click()`); await wait(1500); console.log('방장이 본 안내:', await a.q('#againinfo')); await a.ev(`document.querySelector('#again').click()`); await b.until(`!document.querySelector('#game').hidden`, 8000, '한 판 더'); await wait(1800); await turn(2); await same('두 번째 판');
  // 한방 단어: 차례인 쪽이 쓸 수 있을 때까지 이어 가다가 쓴다 (localhost 에서만)
  if (await a.ev('return !!window.KK')) {
    let hit = ''; for (let k = 0; k < 40 && !hit; k++) { for (const x of [a, b]) if (!hit) hit = await x.ev(`const g=KK.G;if(!g||g.m.turn!==g.me||Date.now()<g.start)return'';const w=[...KK.dict.open(g.m.need,g.m.used,false)].find(w=>KK.dict.isKiller(w));if(!w)return'';const i=document.querySelector('#word');i.value=w;document.querySelector('#dock').requestSubmit();return w`); if (!hit) await turn(1); }
    await wait(mode === 'relay' ? 4000 : 2500); console.log('한방:', hit, '|', await a.q('#notice'), '|', await b.q('#notice'), '| 하트', await a.ev('return KK.G.m.hp.join()'), await b.ev('return KK.G.m.hp.join()')); await b.shot(mode + '-6-한방'); await same('한방 뒤');
  }
  await b.ev(`const q=document.querySelector('#quit');q.click();q.click()`); await a.until(`!document.querySelector('#room').hidden`, 12000, '친구 나감'); console.log('친구가 나간 뒤:', await a.q('#roomstatus'));
} catch (e) { bad++; console.log('ERR', e); } finally { console.log(bad ? `문제 ${bad}건` : '모두 통과'); ch.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch { } process.exit(bad ? 1 : 0); }, 800); }
