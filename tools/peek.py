import re,random,sys
L=open('data/words.txt',encoding='utf-8').read().split('\n')
W={}
for l in L:
    for m in re.finditer(r'([가-힣]+)(\d)',l[2:]): W[l[0]+m[1]]=int(m[2])
random.seed(1)
for f in (0,1,2,3,4,9): print(f,random.sample([w for w in W if W[w]==f],25))
for w in '컴퓨터 스마트폰 기차 사과 나트륨 기쁨 우리 하나 한국 서울 대한민국 이순신 인터넷 게임 떡볶이 김밥 해질녘 노트북 텔레비전 유튜브 로봇 햄버거 피자 치킨 라면 축구 고양이 강아지 선생님 학교 이산화탄소 엘리베이터 와이파이 이메일 리본 력사 여자 자동차 케이크 초콜릿 휴대폰 핸드폰'.split():
    print(w,W.get(w),end=' / ')
