"""국립국어원 사전 XML → 게임용 단어 목록과 뜻풀이.
python -I tools/build_dict.py <korean-dict-nikl 폴더> <kkeutmal/data 폴더>

words.txt : 한 줄에 첫 글자 하나. "가|격1나다0..." (첫 글자를 뺀 나머지 + 등급 숫자)
  1 초급  2 중급  3 고급  4 기초사전에 있음  0 표준국어대사전에만 있음  9 사람만 쓸 수 있음(AI 는 안 씀)
def/NNN.json : 첫 글자 코드 % 400 으로 나눈 뜻풀이
"""
import sys, re, json, glob, os, collections
import xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
HAN = re.compile(r'^[가-힣]{2,}$')
NOUN = {'명사', '대명사', '수사'}
SHARDS = 400
RUDE = re.compile(r'속되게|비속|낮잡아|욕으로|욕하|얕잡|성교|성행위|성관계|성기|음경|음부|생식기|고환|질의 |자위|정액|사정하|매춘|매음|창녀|기생충|음란|외설|강간|겁탈|간통|자살|변태|발기|월경|똥|대변|항문|유방|오입|성적 ')
clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s or '')).strip()
def short(s):
    s = clean(s)
    if len(s) <= 90: return s
    i = s.find('. ', 20, 90)
    return s[:i + 1] if i > 0 else s[:88].rstrip() + '…'
D, F = {}, {}
bad = set()
for f in sorted(glob.glob(os.path.join(src, 'stdict', '*.xml'))):
    for it in ET.parse(f).getroot().iter('item'):
        wi = it.find('word_info')
        if wi is None: continue
        raw, unit = (wi.findtext('word') or '').strip(), wi.findtext('word_unit')
        # '이산화^탄소' 처럼 붙여 써도 되는 전문어는 사람만 쓸 수 있게(9) 넣는다
        joined = unit == '구' and '^' in raw
        if unit != '단어' and not joined: continue
        w = re.sub(r'[-^]', '', raw)
        if not HAN.match(w): continue
        for p in wi.findall('pos_info'):
            if not joined and p.findtext('pos') not in NOUN: continue
            for s in p.iter('sense_info'):
                if s.findtext('type') not in ('일반어', None): continue
                d = clean(s.findtext('definition'))
                cat = {c.text for c in s.iter('cat')}
                if not d or '규범 표기' in d or d[0] in '→⇒' or '북한어' in d or '옛말' in d or '방언' in d: continue
                if '인명' in cat: continue
                if w not in D: D[w] = d; F[w] = 9 if joined else 0
                elif not joined and F[w] == 9: D[w] = d; F[w] = 0
                if RUDE.search(d) or cat & {'지명', '책명', '고유명 일반'}: bad.add(w)
n_std = len(D); STD = set(D)
LV = {'초급': 1, '중급': 2, '고급': 3}
seen = set()
for f in sorted(glob.glob(os.path.join(src, 'krdict', '*.xml'))):
    # 기초사전 파일에는 XML 에 쓸 수 없는 제어 문자가 섞여 있다
    txt = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', open(f, encoding='utf-8', errors='replace').read())
    for e in ET.fromstring(txt.encode('utf-8')).iter('LexicalEntry'):
        ft = {x.get('att'): x.get('val') for x in e.findall('feat')}
        if ft.get('lexicalUnit') != '단어' or ft.get('partOfSpeech') not in NOUN: continue
        w = e.find('Lemma/feat').get('val').replace('-', '').strip()
        if not HAN.match(w): continue
        defs = [x.get('val') for s in e.findall('Sense') for x in s.findall('feat') if x.get('att') == 'definition']
        if not defs: continue
        lv = LV.get(ft.get('vocabularyLevel'), 4)
        if w not in seen or lv < F[w]:
            D[w] = defs[0]; F[w] = lv
            bad.discard(w)
            if RUDE.search(defs[0]): bad.add(w)
        seen.add(w)
for w in F:
    if F[w] == 4 and w not in STD: bad.add(w)  # 설합·알미늄 같은 비표준 표기. 사람은 써도 된다
for w in bad: F[w] = 9
for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extra.txt'), encoding='utf-8'):
    w, _, d = l.strip().partition('|')
    if w and F.get(w, 9) == 9: D[w] = d; F[w] = 4
g = collections.defaultdict(list)
for w in sorted(D): g[w[0]].append(w[1:] + str(F[w]))
open(os.path.join(out, 'words.txt'), 'w', encoding='utf-8', newline='\n').write('\n'.join(k + '|' + ''.join(v) for k, v in g.items()))
os.makedirs(os.path.join(out, 'def'), exist_ok=True)
sh = collections.defaultdict(dict)
for w in D: sh[ord(w[0]) % SHARDS][w] = short(D[w])
for i in range(SHARDS):
    json.dump(sh[i], open(os.path.join(out, 'def', f'{i:03d}.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print('표준', n_std, '전체', len(D), '등급', collections.Counter(F.values()), '첫 글자', len(g))
