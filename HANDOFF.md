# HANDOFF

세션이 끊기거나 컨텍스트가 초기화됐을 때 중단된 지점부터 이어서 작업하기 위한 인수인계 문서다.
작성 시각: 2026-12-11

---

## 바로 시작할 일 (현재 브랜치: `feature/shared-pinned-words`)

1. 백엔드 `CatalogService.WordTreeDto`에서 `pinned`의 실제 응답 필드명 확인 (직전 세션에서 확인 직전 중단됨).
2. 아래 **이슈 #9** 프론트엔드 변경 지점 구현 및 `npm run build` 검증.
3. 작업 완료 후 사용자가 직접 검증할 수 있도록 상세한 검증 절차를 안내하고, 검증 완료 전까지 커밋·PR은 실행하지 않는다.

---

## 현재 상태

| 항목 | 값 |
|---|---|
| 프론트엔드 브랜치 | `feature/shared-pinned-words` (`main`에서 생성, 수정 사항 없음) |
| 프론트엔드 `main` | `d5a3b6d` (PR #10 머지 완료) |
| 백엔드 브랜치 | `dev` (`c8f6d74`, PR #30 포함) |
| 백엔드 실행 | `8080`, `{"status":"UP"}` |
| DB 실행 | Docker `treeplan-db`, `5433` |
| 프론트 실행 | `5173`, `vite --host 127.0.0.1` |
| AI 모드 | mock (`GEMINI_API_KEY` 없음) |

**프론트엔드 코드는 아직 수정하지 않았다.** 백엔드 API 명세 조사까지만 끝난 상태다.

---

## 직전 세션에서 완료된 작업 (이미 `main`에 머지됨)

PR #10 `feature/mobile-responsive` — 이슈 #4, #5 해결.

| 파일 | 내용 |
|---|---|
| `index.html` | viewport에 `viewport-fit=cover` 추가 |
| `src/styles.css` | `safe-area-inset-bottom` 9곳 반영, 모바일 입력 폰트 `16px` (iOS 강제 확대 방지) |
| `src/TreeCanvas.tsx` | `place()`에서 부모 `x`를 가운데 자식 기준으로 변경 |

- `TreeCanvas.tsx:78-82` 부근: 홀수 자식은 가운데 자식 `x`, 짝수 자식은 가운데 둘의 중점에 부모를 배치해 `dx === 0` 수직 직선을 유지한다 (`TreeCanvas.tsx:260-275`).
- 트레이드오프: 가운데 자식 수직 직선을 우선하기로 확정해, 비대칭 트리에서 뿌리가 양 끝 가지 중점보다 약 `44px` 벗어날 수 있다 (#5-3 중앙 배치를 부분 대체).
- 검증 완료: 브라우저 390/768/1440px 및 실제 iPhone Safari 실기 테스트 통과.

---

## 현재 작업: 이슈 #9 단어 고정을 팀 공용으로 전환

### 문제
단어 고정이 로컬 상태(`session.words` + `writeLocal`)에만 저장되고 서버와 동기화되지 않는다.
- A가 고정해도 B 화면에 반영되지 않고, 3개 고정 제한도 각자 따로 계산된다.
- B가 "고정한 단어는 남기기"로 초기화하면 B의 고정 목록만 `keep`으로 전송돼 **A가 고정한 단어가 트리에서 삭제된다.**

### 백엔드 명세 (PR #30 머지·로컬 반영 완료)

| 메서드 | 경로 | 비고 |
|---|---|---|
| `POST` | `/sessions/{sid}/categories/{cid}/pins` | 본문 `{ word: "..." }` |
| `DELETE` | `/sessions/{sid}/categories/{cid}/pins?word=...` | 경로가 아닌 쿼리 파라미터 (`/` 포함 단어 대응) |
| `GET` | `/categories/{cid}/words?sessionId=` | 응답에 `pinned: string[]` 포함 |
| `DELETE` | `/sessions/{sid}/categories/{cid}/words?keepPinned=true` | `keep=` 대신 `keepPinned=true` 사용 |

- 고정/해제 응답: `{ categoryId, pinned: string[] }` (`PinService.PinsResponse`)
- 초기화 응답: `{ categoryId, deleted, kept, pinned }` (`WordTreeService.ResetResponse`, `WordTreeService.java:55`)
- 트리 조회: `CatalogService.WordTreeDto`에 `pins.pinned(sessionId, categoryId)` 전달 (`WordTreeService.java:94`) — **실제 JSON 필드명 먼저 확인 필요**
- 실시간 이벤트 `WORDS_PINNED`: `{ categoryId, pinned, word, action: "PIN" | "UNPIN", byUserId }` (`PinService.java:84`). `pinned`는 변경 후 전체 목록.
- 오류 코드:
  - `TOO_MANY_PINNED` (409) — 팀 전체 3개 초과 (`"단어는 3개까지 고정할 수 있어요. 기존 단어를 해제해 주세요."`)
  - `WORD_NOT_IN_TREE` (404), `WORD_REQUIRED` (400)
- 이미 고정/해제된 단어를 다시 요청하면 오류 없이 현재 목록을 그대로 반환(멱등).

### 프론트엔드 변경 지점 (4개 파일, 8개 항목)

1. **`src/api.ts`**
   - `pinWord`, `unpinWord` 추가
   - `resetTree`에 `keepPinned` 옵션 추가 (`api.ts:236-240`, 기존 `keep=` 배열 쿼리 대체)
   - `WordTree` 타입(`api.ts:167`)에 `pinned` 필드 추가
2. **`src/TreeCanvas.tsx` `toggle` (`TreeCanvas.tsx:303-307`)**
   - 로컬 상태만 수정하지 않고 API 호출 후 응답의 `pinned`로 `session.words` 갱신
   - `TOO_MANY_PINNED` 발생 시 기존 안내 문구 재사용
3. **`src/TreeCanvas.tsx` 트리 로드 effect (`TreeCanvas.tsx:152-187`)**
   - 트리 조회 응답의 `pinned`를 `session.words`에 반영 (`liveKey` 새로고침 경로 포함)
   - 의존성: `[sessionId, categoryId, session.category, reloadKey, session.reroll]`
4. **`src/realtime.ts:7` `SessionEvent.type`**
   - `"WORDS_PINNED"` 타입 추가 (기존: `MEMBER_JOINED`, `MEMBER_LEFT`, `TREE_EXPANDED`, `TREE_RESET`, `RESULT_CREATED`, `SESSION_CLOSED`)
5. **`src/App.tsx` 실시간 구독 (`App.tsx:294-329`)**
   - `WORDS_PINNED` 케이스 추가: 같은 `categoryId`면 `session.words = data.pinned` 반영
   - 타인 동작(`e.data.byUserId` 판별, `App.tsx:296` 기존 로직 활용)이면 `"OO님이 'X'를 고정/해제했어요"` 형태 안내
6. **`src/App.tsx` `resetTree()` (`App.tsx:403-419`)**
   - `keepFixed`(`App.tsx:158`, 다이얼로그 UI `App.tsx:1669-1681`)일 때 `keep=session.words` 대신 `keepPinned=true` 전송
7. **`src/App.tsx` `TREE_RESET` 처리 (`App.tsx:302-314`)**
   - `kept` 필터링 대신 `data.pinned`로 `session.words` 설정
8. **뽑기(`/draws`) `fixedWords`**
   - 팀 공용 목록이 된 `session.words`를 기존대로 전달

### 검증 시나리오 (사용자 직접 검증)
같은 브라우저의 두 탭은 `localStorage`를 공유하므로 **서로 다른 브라우저(또는 시크릿 창/별도 계정) 2개**로 검증한다.
1. A가 단어 고정 → B 화면에 즉시 고정 표시 및 카운트 `1 / 3` 반영
2. B가 해제 → A 화면에서도 즉시 해제
3. A·B 합산 4번째 고정 시도 → `"3개까지"` 안내 표시
4. **고정하지 않은 B가 "고정한 단어는 남기기"로 초기화 → A가 고정한 단어가 유지됨** (핵심 회귀 테스트)

---

## 다음 예정 작업: 이슈 #8 Gemini API 키 입력 UI

*(이슈 #9 머지 후 별도 브랜치에서 진행 — 시작 전 브랜치명만 먼저 추천)*

### 백엔드 명세 (PR #19 머지 완료)
- `RoutingAiClient.java:19` — 헤더 `X-Gemini-Key`
- 키 형식 정규식: `[A-Za-z0-9_.\-]{20,256}` (`RoutingAiClient.java:21`)
- 형식이 틀린 키는 오류 대신 **서버 기본 클라이언트로 fallback**
- 서버는 키를 저장·로그하지 않으며 요청 컨텍스트(`currentRequestKey()`)에서만 읽음
- 서버 환경변수 `GEMINI_API_KEY`가 설정돼 있으면 서버 키 우선

### 프론트엔드 할 일
1. `src/api.ts` `raw()`(`api.ts:73-102`)에서 `localStorage`에 키가 있으면 `X-Gemini-Key` 헤더 주입
2. 키 관리 함수 및 동일 정규식 기반 형식 검증 추가
3. 설정 UI: `type="password"` 입력, 저장/삭제 버튼, `"AI 키 설정됨 / 예시 모드"` 상태 표시
4. 안내 문구: `"본인 키로만 호출됩니다"`, `"공용 PC에서는 사용 후 삭제하세요"`
5. 키 미설정 시 기존 mock 모드 및 `"예시 결과"` 표시 유지
6. Gemini 키 거절 시 오류 안내 (작업 전 백엔드 `AiException.java` / `AiKeyException.java` 및 전역 예외 핸들러에서 HTTP 상태코드·`code` 확인 필요)

### 보안 주의사항
- 키는 `localStorage`에만 보관 (코드·커밋·로그·이슈에 절대 기록 금지)
- URL 쿼리 파라미터 사용 금지 (헤더만 사용), HTTPS 전송 전제
- "키 삭제" 버튼을 눈에 띄게 배치
- 실제 검증은 사용자 본인 키로 직접 진행 (에이전트가 키를 요청하거나 다루지 않음)

---

## 로컬 개발 환경 참고

### 접속 주소 및 CORS
- 로컬 브라우저 접속은 **반드시 `http://localhost:5173`** 사용 (`127.0.0.1:5173`은 백엔드 `CORS_ORIGINS` 불일치로 403 발생).
- iPhone 등 외부 기기 테스트 시에만 Mac LAN IP(`ipconfig getifaddr en0`, 직전 확인 `10.19.227.180`)를 `treeplan-backend/.env`의 `CORS_ORIGINS`에 반영.
- `treeplan-backend/.env`에 이전 테스트용 IP가 하드코딩돼 있으므로, 모바일 테스트가 끝났다면 삭제 권장.

### 백엔드 실행 명령
`gradlew`에 실행 권한이 없고(git mode `100644`), 시스템 기본 Java 26은 Gradle 8.14.3과 호환되지 않으므로 아래 명령으로 실행한다.

```bash
JAVA_HOME="/Users/credit/Library/Java/JavaVirtualMachines/corretto-21.0.11/Contents/Home" sh ./gradlew bootRun
