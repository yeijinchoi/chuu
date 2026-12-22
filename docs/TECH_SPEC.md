# 기술 명세 — 구현자용

**2판 게임은 대본을 한 줄씩 흘리는 이야기 하나와, 그 상태를 그대로 보여 주는 화면으로 나뉜다.** 이야기의 기준은 `STORY_V2.md`와 `SCRIPT_V2_*.md`, 시각 기준은 `DESIGN_SYSTEM.md`다. 지금은 1일차와 2일차 아침까지 들어 있다. 1판 코드는 커밋 `84f664d`에 남아 있다.

## 1. 스택

| 항목 | 결정 |
|---|---|
| 언어·빌드·시험 | TypeScript `strict`, Vite 6, Vitest 3 |
| 장면 | Canvas 2D. 640×360 화면 캔버스에 320×180 배경을 2배로 깐다 |
| UI | 순수 DOM + CSS, 색·간격·글꼴은 `src/ui/styles/tokens.css`의 토큰만 쓴다 |
| 글 | JSON. 대사는 대본 원문 그대로 두고 편집기로 고칠 수 있다 |
| 그림 | 손님·물건·사진·컷씬은 Higgsfield로 만들고 `tools/`가 자르고 줄이고 팔레트 색으로 바꾼다. 새 그림을 코드로 그리지 않는다 |
| 저장 | `localStorage`의 `lumiere.save.v2` |

## 2. 폴더

```
src/core/      DOM·Canvas·window를 쓰지 않는다 (유니티 이식 경계, boundary.test.ts가 검사)
  types.ts     상태·이벤트·물음의 타입, 컷씬 목록 CUTS
  day1.ts      이야기 제너레이터. 순서와 판정이 모두 여기 있다
  session.ts   진행 하나: feed(답) → next() → 이벤트. 저장과 이어하기
  rules.ts     예산 질문·수칙 위반 판정      results.ts  정산·반품·합계
  lines.ts     데이터 한 줄 → 대사·지문·속마음   data.ts  JSON 읽기
src/data/      people · story · kept · products · templates · strings.ko (.json)
src/render/    장면, 손님 스프라이트, 분위기 색, 카운터 자국, cuts.json(컷씬 장 수)
src/ui/
  app.ts       전체 조립. 이벤트 하나를 받아 화면을 맞추고, 물음이 오면 입력 UI를 연다
  bridge.ts    이벤트를 하나씩 꺼낸다. 대사는 넘길 때까지 멈춘다
  cutscene.ts  컷씬 창      card.ts  접수 카드      display.ts  진열과 보관함 서랍
  screens.ts   타이틀·쪽지·태그 떼기·정산·반품·끝 화면      phone.ts  업무폰
src/editor/    문구 편집기 (EDITOR.md)
tools/         make_cuts · make_items · import_customer_sprites · make_bgm_loops · check_script · apply_text_patch
```

## 3. 이야기가 흐르는 방식

- `story(s)`는 `GameEvent`나 물음 `{ type: 'ask', ask }`을 내보내는 제너레이터다. 한 번 꺼낼 때마다 그만큼만 상태가 나아가므로 화면은 늘 `session.state`를 읽으면 된다.
- 저장은 `이름 · 씨앗 · [물음 id, 답]의 기록`뿐이다. 이어하기는 기록을 처음부터 다시 흘려 같은 물음으로 간다. 대사를 고쳐도 저장이 깨지지 않고, 이야기가 바뀌어 기록이 어긋나면 그 자리부터 이어 간다.
- 줄 하나는 `이름: 대사`, `> 지문`, `(속마음) 속말` 중 하나다. 대화창 세 줄을 넘으면 문장 끝에서 나눈다.
- 날짜를 늘릴 때는 `day2.ts`를 같은 방식으로 쓰고 `story`가 이어서 부른다.

## 4. 컷씬 창

물건을 꺼내고 건네고 끼고 놓는 순간에 장면 위로 뜨는 창이다. 도트 영상 20개가 있다.

- **언제 뜨나**: `day1.ts`의 `say(s, 줄들, { 줄 번호: 컷씬 id })`. 글이 아니라 줄 순서로 정하므로 문장을 고쳐도 어긋나지 않는다. 그 줄을 읽는 동안만 떠 있고 다음 줄이나 물음에서 닫힌다.
- **무엇이 도나**: `public/art/cuts/<id>.png`는 208×117 장을 세로로 이어 붙인 시트고 `src/render/cuts.json`에 장 수와 빠르기가 있다. 데스크톱은 2배, 모바일은 화면 픽셀의 정수 배로 보인다. 창이 떠 있어도 대사는 평소처럼 넘어간다. 움직임 줄이기에서는 마지막 장만 보인다. 새벽에는 밝은 회색과 살색을 스탠딩과 같은 단계만큼(평정심 70 이상 한 단계, 그 아래 두 단계) 낮춰서 튼다(`palette.ts`의 `cutKey`).
- **새로 만들 때**
  1. 시작 그림을 Higgsfield로 만든다. **그 손님의 스탠딩 그림(`public/art/customers/`)을 참고 이미지로 넣고 옷·머리 색·소품을 스탠딩과 똑같이 맞춘다.**
  2. 시작 그림을 Higgsfield 영상 도구에 넣는다. 카메라 고정, 배경 정지, 동작 하나만 적는다.
  3. 영상을 `docs/concept/v2-cuts/<이름>.mp4`로 두고 같은 폴더의 `cuts.json`에 구간을 적는다.
  4. `python3 tools/make_cuts.py [id…]`를 돌리고 `types.ts`의 `CUTS`에 id를 넣는다.

## 5. 장면

- 그리기 함수는 색이 아니라 팔레트 키를 받고, 분위기(calm · uneasy · dread · collapse · breach)에 따라 실제 색이 바뀐다. 수칙을 어기면 1.2초 동안 두 색으로 뒤집힌다.
- 낮은 calm, 새벽은 평정심 70 이상 uneasy, 40 이상 dread, 그 아래 collapse다. 04:44와 마네킹 연출은 의도된 것이라 고치지 않는다.
- 카운터 자국(서리·물)은 세 단계로 번지고 문 유리에는 입김이 낀다.

### 5-1. 손님 스프라이트 (컨셉 아트 기반)
- 사람 모습 손님 12명은 코드로 그리지 않고 **캐릭터 시트 이미지**에서 만든다. 그림체를 컨셉 아트와 같게 맞추기 위해서다. 배경은 코드로 그린다.
- **해상도**: 장면은 320×180으로 그리고 화면 캔버스(640×360)에 2배로 깐다. 사람 모습 손님은 장면보다 2배 촘촘한 640×360 기준 도트로 그 위에 그리고, 카운터(앞 레이어)를 다시 덮는다. 장면 해상도로 줄이면 눈·코·입이 1~2도트가 되어 사라지기 때문이다.
- 원본: `docs/concept/sheets/sheet-{a,b,c}-open.png`(4명씩 같은 크기·구도·얼굴 구조로 한 장에 그린 시트), `-closed.png`(눈만 감은 같은 시트), `-alpha.png`(배경 제거 알파).
- 변환: `python3 tools/import_customer_sprites.py` → `public/art/customers/<id>.png`, `<id>.blink.png`(눈 감은 프레임에서 달라진 픽셀만), `manifest.json`(장면 좌표, 숨쉬기 분할선). 모든 시트를 같은 배율로 줄여 도트 밀도를 통일한다. 색은 매장 팔레트(Dusk Mono 24)에 Lab 거리로 맞추고(포인트 색은 원본 채도가 충분할 때만), 고립 잡티를 지우고, 바깥 테두리를 한 단계 어둡게(sel-out) 둘러 배경과 같은 도트 질감으로 만든다.
- 새 손님을 추가할 때는 기존 시트를 참고 이미지로 넣어 같은 형식의 시트를 만들고, 스크립트의 `SHEET_IDS`에 등록한다.
- **대기 동작(라이브2D 느낌)**: 2.5~5.5초마다 0.12초 눈 깜빡임, 3.2초 주기로 상체 1도트 숨쉬기(카운터 위 손은 고정). 마시 씨(눈꺼풀 없음), 얼굴 없는 여자, 가면 배우는 깜빡이지 않는다. `prefers-reduced-motion`이면 숨쉬기를 끈다.
- mood가 calm이 아니면 스프라이트 픽셀을 가장 가까운 팔레트 키로 보고 장면과 같은 mood 규칙으로 바꾼다(`src/render/sprites.ts`).
- 스프라이트를 못 불러오면 그 손님은 코드로 그린 도트로 대체된다.

## 6. 시험

`npm test`가 통과해야 커밋한다. 배포도 시험이 통과해야 나간다.

- `story.test.ts`: 금액, VIP, 접수 카드, 수칙, 저장·이어하기, 무작위 1,000판이 끝까지 가는지
- `cuts.test.ts`: 컷씬 그림과 장 수, 고른 길마다 뜨는 순서, 물음 앞에서 닫히는지
- `strings.test.ts`: 화면과 이야기가 부르는 문구와 그림이 모두 있는지
- `boundary.test.ts` · `noHex.test.ts`: 코어 경계, 토큰 밖의 색
- `python3 tools/check_script.py`: 게임 글과 대본(`SCRIPT_V2_*`)이 다른 곳을 뽑아 준다

## 7. 유니티로 옮길 때

`src/core`의 제너레이터는 C# `IEnumerator`로, 이벤트와 물음은 같은 이름의 클래스로 옮긴다. `src/data/*.json`과 `public/art`의 PNG는 그대로 쓴다. 분위기 색은 팔레트 교체 셰이더 하나로 바꾼다.

## 8. 배경음악
- 곡 4개(`public/audio/loop-{title,afternoon,dawn,finale}.mp3`, 각 약 40~57초 반복). 타이틀·엔딩 = title, 오후 = afternoon, 새벽 = dawn, 04:44·마지막 밤 = finale. 장면이 바뀌면 1.6초 교차 페이드(`src/ui/bgm.ts`).
- 브라우저 정책상 첫 클릭·키 입력 뒤에 시작한다. 음소거는 M 키 또는 구석의 ♪ 버튼이고 저장소에 기억한다.
- 원곡은 Higgsfield의 ElevenLabs Music v2.5(연주곡, 반복용 프롬프트)로 만들었고, `tools/make_bgm_loops.py`가 처음 3초와 끝 3초를 겹쳐 끊김 없이 반복되게 한다. 곡을 바꾸려면 새 원곡을 같은 이름으로 넣고 이 스크립트를 다시 돌린다.
