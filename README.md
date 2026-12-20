# 끝말잇기

https://jaycestart.github.io/kkeutmal/

AI(네 단계)와, 또는 방 번호로 친구와 하는 끝말잇기. 한 기기로 번갈아 할 수도 있다.

- `core.js` 규칙·사전·AI, `link.js` 친구 연결, `app.js` 화면
- `npm test` 규칙과 AI 시험, `node tools/net.mjs <폴더> direct|box|relay` 크롬 두 화면으로 친구 대전 시험 (먼저 8799 포트로 이 폴더를 열어 둔다)
- `python -I tools/build_dict.py <korean-dict-nikl 폴더> data` 사전 다시 만들기
- 파일을 고치면 `?v=` 숫자(index.html, app.js, sw.js)를 함께 올린다

## 저작권

`data/` 의 단어와 뜻풀이는 국립국어원 표준국어대사전과 한국어기초사전을 게임에 맞게 고르고 줄인 것으로, [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)을 따른다. 예문과 소리는 넣지 않았다. 원본 파일은 [spellcheck-ko/korean-dict-nikl](https://github.com/spellcheck-ko/korean-dict-nikl)에서 받았다. `vendor/peerjs.min.js` 는 MIT 라이선스.
