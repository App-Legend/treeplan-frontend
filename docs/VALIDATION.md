# 검증 기록

2026-10-17, Chromium 기반 Codex 브라우저에서 확인했습니다.

- TypeScript strict 검사와 Vite 프로덕션 빌드.
- PC 1440px 및 모바일 390px에서 24개 상태씩 총 48개 확인: 문서 가로 넘침 없음, 깨진 이미지 없음.
- 320 / 767 / 768 / 1024px에서 시작·트리·결과·로그인·히스토리 5개 대표 상태의 가로 넘침 추가 확인.
- 시작 → 카테고리 선택 → 가지 확장 → 단어 3개 고정 → 생성 → 결과물 흐름.
- 결과물 직접 수정 후 새로고침 시 보존, 세부안 보완 완료 표시.
- 로그인 폼 오류와 데모 로그인, 히스토리 검색.
- Markdown 실제 다운로드 및 한글 본문 확인.
- 대표 PC/모바일 화면의 시각 검토. 콘솔 오류/경고 없음.
- Figma SVG를 로컬 파일로 포함하고, 폰트를 WOFF2로 변환해 약 22.8MB에서 4.9MB로 축소.

## 검증 한계

Safari/Firefox 및 실제 휴대기기에서 별도로 검사하지 않았습니다. 터치 제스처는 구현되어 있으나 실제 기기의 멀티터치 검증은 하지 않았습니다. TXT는 MD와 동일한 다운로드 경로를 사용하지만 별도 파일 저장 확인은 하지 않았습니다. PDF는 인쇄 스타일과 브라우저 인쇄 기능을 사용하며 실제 PDF 저장까지 자동 검사하지 않았습니다. 인증·AI·협업 서버는 범위에 포함되지 않아 관련 서버 통합 검사는 없습니다.

## AI 키 확인 (2026-12-13)

- `npm run build`(타입 검사 + 빌드) 통과.
- CI와 같은 `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npm run build` 통과, 자산 주소 `/team2/assets/…` 확인, 루트 `/assets/` 주소 0개.
- 키 확인 API는 백엔드 PR(App-Legend/treeplan-backend#36)가 아직 머지되지 않아 실제 응답으로 확인하지 못했습니다. 응답 형식은 해당 PR의 `POST /api/ai/key-check`(`aiEnabled`/`source`/`mode`/`wordMode`)에 맞춰 구현했습니다.
- 키 값은 `localStorage`에만 저장되고 요청 헤더(`X-Gemini-Key`)로만 전송됩니다. `console.*` 출력은 없습니다.

## 프론트 main → 백엔드 dev 배포 자동 요청 (2026-12-13)

- `.github/workflows/ci.yml` 에 `deploy-backend` job 추가: `needs: build`, `if: push && refs/heads/main` 이므로 PR에서는 실행되지 않고 빌드 실패 시에도 실행되지 않습니다.
- 워크플로 YAML 파싱(`js-yaml`)과 단계의 셸 스크립트 구문(`bash -n`) 검사를 통과했습니다.
- 토큰이 없을 때 `::warning::`만 남기고 exit 0 (배포 요청 없음), 토큰이 있을 때 `gh api -X POST .../dispatches` 호출 — `gh`를 가짜 실행 파일로 대체해 두 경우를 확인했습니다. 실제 요청은 `ref=dev`, `inputs[frontend_ref]=<커밋 SHA>`, `inputs[reason]=frontend main <앞 7자리>`로 백엔드 `dev-registry.yml`의 입력 규칙과 일치합니다.
- 백엔드 `dev-registry.yml`(dev 브랜치)이 `workflow_dispatch` 입력을 받고 `Frontend commit`을 실행 요약에 표시하는 것을 확인했습니다. 백엔드 워크플로 상태는 `active`입니다.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npm run build` 통과.
- 실제 배포 반영은 이 저장소의 `main` 머지 뒤에만 일어나므로 이 시점에서는 확인하지 않았습니다. 토큰의 백엔드 저장소 Actions 쓰기 권한은 시크릿 등록 시점(12/12) 이후 변경 여부를 확인하지 않았습니다.

## 실행안 실시간 반영 (RESULT_UPDATED) (2026-12-13)

- `tsc -b` 타입 검사와 `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npm run build` 통과.
- `applyResultUpdate`(칸 반영+버전 병합)와 `saveEdit`의 "고친 칸만 전송" diff를 로컬에서 단위 검증 — 전체 케이스 통과.
- 라이브 서버(`https://daelim.minq.live/team2/api`)에서 실제 검증: 게스트 세션 생성 → 트리 확장 → draw → idea → result → WebSocket 구독 후 PATCH. 서버가 보낸 `RESULT_UPDATED`가 `{resultId, byUserId, byName, items:{concept:{content,version}}}` 형식으로 정확히 도착하고, `GET /results/{id}` 응답에 `itemVersions`가 포함됨을 확인.
- 두 계정(팀원) 간 실시간 전달 시나리오는 실행하지 않았습니다 — 배포 주소에서 수동 검증 필요. 특히 "편집 중인 칸 입력이 사라지지 않는지"를 두 브라우저로 확인할 것.

## 작업 화면 참여자 수 표시 (2026-12-13)

- 데스크톱 작업 화면의 프로필 옆에 `참여자 N명`을 표시합니다. 서버 세션의 `members.length`를 사용하고, 예시 화면에서는 기존처럼 팀 여부에 따라 1명 또는 2명을 보여줍니다.
- 모바일 상단과 참여자 팝업도 같은 `memberCount` 값을 사용하도록 정리했습니다. 참여자 입장·퇴장 알림 뒤 기존 `refreshSession`이 세션 정보를 다시 불러오므로 인원 수도 함께 갱신됩니다.
- `git diff --check` 통과. 타입 검사와 프로덕션 빌드는 자동 실행 권한이 거부되어 이번 변경에서는 확인하지 못했습니다. 데스크톱 표시와 두 계정 간 인원 수 갱신은 브라우저 수동 검증이 필요합니다.

## 참여자 온라인·오프라인 표시 (2026-12-13)

- 백엔드 `dev` 브랜치에 `members[].online`(`SessionDtos.MemberDto`)과 `MEMBER_ONLINE`/`MEMBER_OFFLINE`(`OnlineStatusListener`)이 구현되어 있음을 확인했습니다. 이벤트 payload는 `{ userId, name }`입니다.
- 라이브 서버(`https://daelim.minq.live/team2/api`)의 `GET /sessions/{id}` 응답에서 `members[].online`이 실제로 내려오는 것을 확인했습니다.
- `GET /sessions/{id}` 응답으로 처음 상태를 그리고, `MEMBER_ONLINE`/`MEMBER_OFFLINE` 알림은 해당 참여자의 상태만 바꿉니다(`withMemberOnline`). 세션 전체를 다시 불러오지 않습니다.
- `withMemberOnline`/`onlineMemberCount` 단위 점검 — 대상 한 명만 바뀌고, 명단에 없는 사람이면 같은 객체를 반환하며, 온라인 수 계산이 맞는 경우 전체 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npm run build`(타입 검사 + 빌드) 통과.
- 두 계정으로 탭을 닫고 몇 초 뒤 오프라인으로 바뀌는지, 화면에 점과 글자가 함께 보이는지는 브라우저 수동 검증이 필요합니다. 자동 검증에서 두 계정의 실시간 시나리오는 실행하지 못했습니다.

## AI 키 없을 때 단어 안내 (AI_KEY_REQUIRED) (2026-12-14)

- 백엔드 `dev` 브랜치를 확인했습니다. `AI_KEY_REQUIRED`는 400 코드이고, 단어 확장(`WordTreeService.expand`)에서만 발생합니다. 아이디어·실행안 생성은 기존대로 `INVALID_AI_KEY`만 냅니다. 배포 기본값은 `app.ai.mock-words=false`라 키가 없으면 단어 확장이 이 오류로 막힙니다.
- `AI_KEY_REQUIRED`는 알림에 "AI 키 설정" 버튼을 붙이지만 **키 상태를 '확인 실패'로 바꾸지 않습니다**(키가 틀린 게 아니라 없는 것이라 예시 모드 유지). `INVALID_AI_KEY`의 기존 동작('확인 실패'로 변경 + 버튼)은 그대로입니다.
- 알림 중복: 자동 뻗기(`TreeCanvas`)는 이미 `Promise.allSettled` 결과에서 **첫 실패 1건만** 알림으로 보여 줍니다. 뿌리 3개가 같이 실패해도 알림은 한 번만 뜹니다.
- 트리 하단에 "AI 키를 연결하면 단어가 뻗어요" 안내와 "AI 키 설정" 버튼을 상시로 표시합니다. 키를 넣고 단어가 정상적으로 뻗으면 안내는 사라집니다.
- `npx tsc -b`(타입 검사) 통과, `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과(자산 주소 `/team2/…` 확인), `git diff --check` 통과.
- 오류 분기 판정(`AI_KEY_REQUIRED` / `INVALID_AI_KEY` / 그 외)을 프론트와 같은 코드로 단위 점검 — 버튼 표시 여부와 키 상태 변경 여부 11개 항목 전체 통과.
- 실행하지 못한 것: 키가 없는 상태로 배포 주소를 열어 실제 안내와 버튼이 보이는지 브라우저 수동 확인이 필요합니다. 백엔드 `dev` 배포는 PR #43 머지 후 CI가 Maven 429로 실패해 재시도가 필요했을 수 있습니다.

## 예시 모드 제거 · AI 키 필수화 (2026-12-14)

- 예시(mock) 모드를 화면에서 완전히 걷어냈습니다. 헤더 상태 문구 `예시 모드` → `AI 키 필요`, 결과 화면의 `예시 결과예요` 문구와 `[예시 모드]` 접두사를 제거했습니다.
- **키가 없으면 서비스를 쓸 수 없습니다.** 회원·게스트 모두 처음 열면 AI 키 설정 창이 강제로 뜨고, 키를 입력하기 전에는 다른 화면으로 넘어갈 수 없습니다. 서버에 AI 키가 설정돼 있어도 **사용자 본인 키를 입력해야** 합니다(사용자 확인으로 확정).
- 구현 방식: `needKey = !preview && !hasGeminiKey`. 키가 없으면 `Modal`의 `dismissible=false`로 배경 클릭·Esc를 막고, 배경(header·main)을 `inert` 처리해 탭 이동도 막습니다. `closeOverlay`도 키가 없는 상태에서는 `aiKey` 창을 닫지 않습니다.
- `generate`·`createResult`·`refine`은 키가 없으면 요청을 보내지 않고 키 설정 창으로 갑니다. 서버가 아이디어·실행안에서 `AI_KEY_REQUIRED`를 내지 않아(백엔드는 `AiKeyRequiredException`을 단어 확장에서만 씁니다) 예시 결과가 그대로 보일 수 있기 때문입니다.
- 이슈 #31("실제 AI 결과에도 '예시 결과예요' 문구가 나옴")의 원인도 함께 고쳤습니다. `GET /results/{id}`와 `PATCH /results/{id}`가 `X-Gemini-Key` 헤더를 보내지 않아 서버가 `aiMode: "mock"`로 계산하고 있었습니다. 두 요청 모두 저장된 키를 헤더로 보내도록 바꿨습니다.
- 설계 검토 화면(`/#/preview/*`)은 서버에 붙지 않는 데모이므로 게이트를 적용하지 않았습니다.

### CLI 검증

- `npx tsc -b` 통과, `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과, `git diff --check` 통과.
- 게이트 판정(프리뷰 제외, 키 유무, 모달 닫기 가드, 오류 코드 판별) 자가 점검 10개 항목 통과.

### 브라우저 자동 검증 (로컬 개발 서버)

- 키 없이 열면 AI 키 설정 창이 바로 뜨고, 배경 header·main이 `inert`가 됩니다.
- Esc·배경 클릭·다른 모달(로그인)로 바꿔도 `aiKey` 창이 유지됩니다.
- 키를 저장하면 창이 닫히고 헤더가 `AI 키 확인 필요`로 바뀝니다. 이때 `연결 확인`·`키 삭제` 버튼이 보입니다.
- `키 삭제`를 누르면 게이트가 다시 작동해 창이 강제로 다시 열립니다(첫 구현에서 이 재작동이 빠져 있어 수정했습니다).
- 게스트(비로그인) 상태에서도 동일하게 게이트가 적용됩니다. `/#/preview/09` 같은 설계 검토 화면은 게이트 없이 정상 표시됩니다.

### 실행하지 못한 것

- 실제 Gemini 키로 저장·연결 확인(서버 `POST /api/ai/key-check` 호출)까지의 전체 흐름은 로컬 백엔드가 없어 자동 검증하지 못했습니다. 브라우저 수동 확인이 필요합니다.
- 배포 주소(`https://daelim.minq.live/team2/`)에서의 확인은 프론트 CI → 백엔드 이미지 배포가 선행되어야 합니다.

## 옛 기준 문구 수정 · 게스트 이름 수정 (2026-12-14)

이슈 #33(옛 기준 문구), #32(게스트인데 "김방장"으로 표시)을 고쳤습니다. 브랜치는 `feat/remaining-frontend-tasks`(기준 `dev`).

### 문구 수정 (#33)

- `src/App.tsx` 첫 화면: "무작위 단어 3개를 AI가…" → "트리에서 마음에 드는 단어 3개를 직접 골라 AI가…". 실제 흐름은 트리에서 직접 3개를 고정하는 방식입니다.
- `src/TreeCanvas.tsx` 캔버스 라벨: "고정 가지 2 + 랜덤 가지 1" → "하위 카테고리 3개". 서버는 하위 카테고리 3개를 고정으로 제공합니다.
- `src/TreeCanvasPreview.tsx`(설계 검토용 프리뷰)에도 같은 문구를 맞췄습니다.
- 프리뷰 카운터 기준도 실제 화면과 같게 바꿨습니다. 이전에는 **단어 수**를 세어 "3 / 20"처럼 보이었고, 실제 화면·서버는 **뻗은 횟수**를 셉니다(가지마다 최대 10번). 이제 `expandCounts` 상태로 횟수를 세고 "1 / 10회"로 표시합니다.
- 더 이상 쓰이지 않는 `랜덤` 배지와 `random-tag` 스타일, `tree-layouts.json`의 `random` 필드를 함께 지웠습니다.

### 게스트 이름 수정 (#32)

- 실제 화면의 이름 fallback이 `"김방장"` → `"게스트"`입니다(`src/App.tsx`의 사이드 프로필, 상단 참여자 버튼, 참여자 모달).
- 백엔드는 게스트 사용자의 이름을 `"게스트"`로 만듭니다(`User.guest`). 화면의 fallback도 같은 말을 쓰도록 맞췄습니다.
- 프리뷰 화면(`/#/preview/*`)은 Figma 예시 데이터이므로 "김방장" 그대로 두었습니다. 회원가입 입력칸의 placeholder도 예시 이름이라 유지합니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.
- 빌드 산출물 문자열 점검: "무작위" 0개, "랜덤 가지" 0개, "최대 20개" 0개, "하위 카테고리 3개" 4개. "김방장" 4개는 전부 프리뷰 초기값·프리뷰 토스트·프리뷰 참여자 목록·회원가입 placeholder입니다.

### 실행하지 못한 것

- 브라우저를 띄우지 않아 실제 화면(게스트·로그인 사용자, PC·모바일, 프리뷰)을 눈으로 확인하지 못했습니다.
- 프리뷰에서 뻗기를 10번 채워 "최대 10번까지" 안내가 뜨는지, 카운터가 1 → 10으로 오르는지는 브라우저 수동 확인이 필요합니다.
- 로그인한 사용자의 이름이 회전("(방장)" 표시) 상태에 맞게 보이는지는 브라우저 수동 확인이 필요합니다.

## 결과 화면 단어별 이유·개선 질문, 히스토리 참여자 (2026-12-14)

이슈 #34(단어별 이유·개선 질문), #28(히스토리 참여자 표시)을 고쳤습니다. 브랜치는 `feat/result-and-history-details`(기준 `dev`).

### 결과 화면 (#34)

- 백엔드 `ResultResponse`에 이미 있는 `wordReasons: List<WordReason(word, reason)>`, `improvementQuestions: List<String>`을 화면에 표시합니다. 서버를 새로 고칠 필요는 없습니다.
- `src/api.ts`의 `Result`, `src/data.ts`의 `Plan`에 두 필드를 추가하고 `toPlan()`에서 매핑합니다.
- 단어별 이유는 결과 화면 `result-intro`의 "사용한 단어" 칩 아래에 표시합니다. 개선 질문은 결과 섹션 뒤에 새 번호 섹션("더 생각해 볼 질문")으로 표시합니다. 번호는 `result.sections.length + 1`로 계산해 고정값이 아닙니다.
- 값이 없거나 빈 배열이면 섹션 자체를 렌더링하지 않습니다. 예전에 만든 결과물(서버에서 빈 목록을 주는 경우)도 그대로 보입니다.
- 수정 모드(`mode === "edit"`)에서는 표시하지 않습니다. 읽기 전용 정보라 편집 대상이 아닙니다.
- 프리뷰용 `samplePlan`에도 예시 데이터를 넣어 디자인 검토가 되게 했습니다.

### 히스토리 참여자 (#28)

- 백엔드 PR #44(병합 완료)가 `GET /history` 항목마다 `members: List<MemberBrief(userId, name, role)>`를 줍니다. `HistoryService.membersOf`는 **현재 명단** 기준이라, "세션 나가기"를 누른 사람은 빠집니다(탭만 닫은 사람은 남습니다).
- 팀 세션(`h.teamSession`)일 때만 카드에 참여자 줄을 표시합니다. 형식은 `성수연(방장) · 노신용(나)`입니다.
- 방장은 `(방장)`, 내가 들어 있으면 `(나)`를 붙입니다. `api.currentUser()?.id`와 비교합니다.
- 3명 이상이면 `성수연(방장) 외 2명`으로 줄이고 전체 이름은 `title`(툴팁)로 보여 줍니다.
- 혼자 한 세션(팀이 아니거나 `members`가 비어 있음)은 참여자 줄을 숨깁니다.
- 이슈에 있던 "히스토리 상세(결과물 열기)에서도 표시"는 **선택 사항**이라 이번 범위에서 빼고 카드만 했습니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.
- 히스토리 참여자 표시 로직 자가 점검 5개 항목 통과(팀 아님·빈 명단·혼자 팀·2명 팀·3명 팀).
- 새 CSS 선택자(`word-reasons`, `question-list`, `history-members` 등)가 `styles.css`에 모두 정의돼 있는지 확인했습니다.

### 실행하지 못한 것

- 실제 AI(사용자 Gemini 키)로 새 결과를 만들어 `wordReasons`·`improvementQuestions`가 실제 응답으로 들어오는지는 브라우저 수동 확인이 필요합니다.
- 두 계정으로 함께 만든 결과물이 히스토리 카드에 두 사람 이름과 방장 표시로 보이는지는 브라우저 수동 확인이 필요합니다(이슈 #28의 완료 기준).
- PC·모바일 화면 배치와 인쇄(PDF 낳기)에서 새 섹션이 깨지지 않는지는 수동 확인이 필요합니다.

## 동시 편집 충돌 감지 (baseVersions) (2026-12-15)

이슈 #36의 앞부분(충돌 감지)을 고쳤습니다. 브랜치는 `feat/conflict-detection`(기준 `dev`).

### 서버가 이미 하는 일

- `PATCH /results/{id}` 는 `baseVersions`(선택)를 받습니다. 화면이 마지막으로 본 항목별 수정 횟수와 서버의 값이 다르면 그 항목은 덮어쓰지 않고 **409 `STALE_VERSION`** 으로 거절합니다.
- 거절할 때 오류 본문에 `data: { staleItems: [...], current: <최신 결과물> }` 을 함께 줍니다(`ErrorResponse`의 `data`).
- `baseVersions` 를 보내지 않으면 예전처럼 마지막 저장이 이깁니다.

### 프론트 변경

- `src/api.ts`
  - `ApiError` 에 `data` 필드를 추가해 서버가 준 추가 정보를 받습니다.
  - `updateResult(id, items, baseVersions)` 로 `baseVersions` 를 보냅니다.
  - `isStaleVersion(e)`(409 `STALE_VERSION` 판별)와 `staleVersionData(e)`(추가 정보 꺼내기) 헬퍼를 추가했습니다.
- `src/App.tsx` `saveEdit()`
  - 고친 칸의 키마다 마지막으로 본 `versions` 값을 `baseVersions` 로 보냅니다. 서버가 준 `itemVersions` 에 없는 칸은 0입니다(서버도 0으로 간주합니다).
  - 409 를 받으면 `handleConflict()` 로 갑니다.
- `handleConflict()`
  - 서버가 준 최신 결과물(`data.current`)로 화면을 갱신합니다. 없으면 `GET /results/{id}` 로 다시 불러옵니다.
  - **충돌한 칸(`staleItems`)만** 최신 내용으로 바꿔 넣고, 나머지 칸은 사용자가 입력한 내용을 그대로 둡니다.
  - 편집 모드를 유지해 "다시 저장해 주세요"로 이어지게 합니다.

### 판단한 부분

- 서버가 `staleItems` 를 주면 그 목록만, 안 주면 보낸 칸 전체를 충돌로 봅니다.
- **사용자가 입력한 내용을 조용히 지우지 않았습니다.** 충돌한 칸은 최신 내용으로 바꾸고, 나머지 칸은 그대로 보존한 뒤 다시 저장할 수 있게 했습니다. (무조건 재조회하면 작성 중인 내용이 사라집니다.)
- 제목 수정은 서버에 안 보내는 구조라(기존에도 items 만 보냄) 충돌 대상이 아닙니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.
- 충돌 처리 로직 자가 점검 4개 항목 통과(충돌 칸만 교체·`staleItems` 없을 때·최신 내용 못 받았을 때 입력 보존·지정된 칸만 교체).
- `baseVersions` 계산 자가 점검 3개 항목 통과(값 유지·없으면 0·일부만).
- 서버의 stale 판정 기준(`baseVersions.containsKey(k) && !Objects.equals(baseVersions.get(k), versions.getOrDefault(k, 0))`)과 화면이 보내는 값이 같은 기준인지 대조했습니다.

### 실행하지 못한 것

- **두 계정으로 동시에 같은 칸을 고쳐 409 가 실제로 나는지 확인하지 못했습니다.** 서버가 409 를 내는 것은 확인했지만(백엔드 코드), 브라우저에서 두 사람이 동시에 편집하는 시나리오는 실행하지 못했습니다.
- 409 후 "최신 내용으로 바꿨으니 다시 저장해 주세요" 안내와, 충돌하지 않은 칸의 입력이 보존되는지 브라우저 수동 확인이 필요합니다.
- 같은 칸이 아니라 **다른 칸**을 각자 고치는 경우에는 충돌이 나지 않고 둘 다 저장되는지도 확인이 필요합니다.

## 참여자 편집 중 표시 (presence) (2026-12-15)

이슈 #36의 나머지(참여자 커서·편집 중 표시)를 고쳤습니다. 같은 브랜치 `feat/conflict-detection`.

### 서버가 이미 하는 일

- `POST /app/sessions/{sessionId}/presence` 로 STOMP 메시지를 보내면, 서버가 같은 세션 참여자 모두에게 `PRESENCE` 세션 이벤트로 전달합니다(`PresenceController`).
- 메시지 형식(`PresenceMessages.Message`): `{ resultId, itemKey?, state, cursor? }`. `state` 는 `VIEWING` / `EDITING` / `IDLE`. `cursor` 는 0~5000, `itemKey` 는 40자 이하.
- 서버는 30초(TTL) 안에 다시 알려 온 사람만 남깁니다. 응답에는 `expiresAt` 가 붙습니다.
- 서버는 `SEND` 를 일반적으로 막고 `/app/sessions/{id}/presence` 만 세션 참여자에게 허용합니다(`StompAuthInterceptor`).

### 프론트 변경

- `src/realtime.ts`
  - `subscribeSession` 이 `{ close, sendPresence }` 를 돌려주도록 바꿨습니다. 기존 호출은 반환값을 버리면 그대로 동작합니다.
  - STOMP `SEND` 프레임을 만들어 `/app/sessions/{id}/presence` 로 보냅니다. 연결이 아직 안 됐으면 마지막 메시지만 보관했다가 연결되면 보냅니다.
  - `SessionEvent` 타입에 `"PRESENCE"` 를 추가했습니다.
- `src/App.tsx`
  - `presence` 상태로 팀원별(아이디 기준) 보거나 고치는 항목을 저장합니다.
  - 결과 화면을 열면 `VIEWING` 을 보내고, 떠나면 `IDLE` 을 보냅니다.
  - 수정 모드에서 textarea 에 포커스하면 `EDITING`, 커서 이동·입력하면 커서 위치와 함께 `EDITING` 을 보냅니다. 포커스를 벗어나면 `IDLE`.
  - 같은 항목을 보고·고치는 팀원이 있으면 그 항목 제목 아래에 "OO님이 고치는 중" / "OO님이 보는 중" 을 표시합니다.
  - 서버 TTL(30초)이 지난 표시는 5초 간격으로 확인해 지웁니다.
  - 구독이 늦게 열렸을 때 보내지 못한 커서 상태가 유실되지 않도록 마지막 상태를 보관했다가 구독 직후 보냅니다.

### 판단한 부분

- **커서 위치는 보내만 하고 화면에 줄로 그리지 않았습니다.** 이슈의 "커서 표시" 를 항목 안의 정확한 위치 표시로 구현하면 textarea 의 글자 좌표 계산이 필요해 복잡해집니다. 이번엔 "누가 어느 칸을 고치는 중" 인지만 화면에 보여 주고, 커서 값은 서버 규격에 맞춰 전송합니다.
- 화면에는 같은 칸을 보는 팀원도 "보는 중" 으로 표시합니다. 서버가 `VIEWING` 을 구분해 보내기 때문입니다.
- 항목 키는 서버 양식 키(`concept`, `ingredients` 등)를 그대로 씁니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.
- STOMP `SEND` 프레임 형식 자가 점검 통과(헤더 뒤 빈 줄 → body → NUL).
- 서버의 `PresenceMessages.isValid` 기준과 화면이 보내는 값 대조 8개 항목 확인(상태값·커서 범위·키 길이).

### 실행하지 못한 것

- **두 브라우저로 편집 중 표시가 실제로 뜨는지 확인하지 못했습니다.** 서버 구현은 확인했지만(백엔드 코드), 실제 STOMP 송수신은 브라우저에서 확인하지 못했습니다.
- WebSocket `SEND` 가 서버의 `StompAuthInterceptor` 를 통과하는지(세션 참여자만 허용)도 라이브 확인이 필요합니다.
- textarea 에 포커스했을 때 "고치는 중" 이 뜨고, 포커스를 벗어나면 사라지는지 수동 확인이 필요합니다.
- 결과 화면을 떠났을 때 "보던 중" 표시가 30초 안에 사라지는지 수동 확인이 필요합니다.

## 나만의 카테고리 만들기·수정·삭제 (2026-12-15)

이슈 #35 (기획서 Should 8번). 서버는 이미 카테고리 만들기를 지원하지만 화면에 만드는 곳이 없었습니다.

### 서버가 이미 하는 일 (백엔드 dev)

- `POST /categories` `{ name, roots: [3개] }` → 201, `{ id, name, slug, custom: true, roots: [{id, text}] }`
- `PATCH /categories/{id}` 로 이름과 하위 카테고리 3개를 고칩니다. `DELETE /categories/{id}` 는 204.
- 로그인한 사용자만(게스트는 403 `LOGIN_REQUIRED`). 이름·하위 이름 각 1~20자, 하위는 정확히 3개, 한 사람당 10개까지.
- `GET /categories` 응답의 `custom` 값으로 내가 만든 것인지 구분합니다. 기본 3개 뒤에 붙습니다.
- 지운 카테고리는 목록에서만 사라지고 이전 아이디어·결과물은 그대로 열립니다.

### 프론트 변경

- `src/api.ts`
  - `CategoryDto` 에 `custom`, `CategoryDetail` 타입 추가.
  - `createCategory` / `updateCategory` / `deleteCategory` / `categoryRoots` 추가.
- `src/data.ts`
  - `Category` 를 기본 3개 + 임의 문자열(사용자가 만든 이름)을 허용하도록 넓혔습니다.
- `src/App.tsx`
  - 서버 카테고리 목록을 `catList`에 담아 `categoryNames`로 렌더링합니다(서버 목록을 못 받으면 기본 3개).
  - 로그인하면 "카테고리 만들기" 버튼이 사이드바(데스크톱)와 분야 밴드(모바일)에 뜹니다.
  - `CategoryModal` — 이름 1개 + 하위 카테고리 3개를 입력받아 만들기·수정합니다. 서버 제약(길이, 서로 겹치지 않음)을 폼에서 먼저 검사합니다.
  - 내가 만든 카테고리 카드에는 "수정" 버튼이 뜨고, 그 안에서 삭제할 수 있습니다(삭제 확인 창).
  - 로그인·로그아웃하면 카테고리 목록을 다시 불러옵니다(내가 만든 것만 로그인한 사람에게 보입니다).
  - 이름을 바꾸면 지금 고른 분야도 새 이름으로 따라가고, 지우면 남아 있는 첫 분야로 옮겨 갑니다.
  - 히스토리 필터에도 내가 만든 분야가 나타납니다.

### 판단한 부분

- **단어를 트리에 직접 넣는 기능은 넣지 않았습니다.** 서버에 그 API가 없어(#35 할 일에도 "백엔드와 따로 논의"로 적혀 있음), 이번 범위 밖입니다.
- "수정" 버튼은 데스크톱 사이드바 카드에만 넣었습니다. 모바일 밴드는 좁아서 "만들기" 버튼만 두고 수정은 데스크톱에서 하도록 했습니다.
- 서버가 403 `LOGIN_REQUIRED` 를 주면 서버 문구를 그대로 보여 줍니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.

### 실행하지 못한 것

- **만들기·수정·삭제를 실제 서버에 붙여 확인하지 못했습니다.** 서버 코드와 API 규격은 확인했지만 브라우저에서 실제 요청은 보내지 않았습니다.
- 게스트에게 "만들기" 버튼이 안 보이는지(로그인 전에는 목록에 안 뜬다) 수동 확인이 필요합니다.
- 카테고리가 10개를 넘었을 때 `TOO_MANY_CATEGORIES` 안내가 뜨는지 수동 확인이 필요합니다.
- 같은 이름으로 만들었을 때 `CATEGORY_NAME_TAKEN` 안내가 뜨는지 수동 확인이 필요합니다.
- 만든 카테고리로 트리를 펼치면 하위 3개 이름이 각 가지 제목으로 나오는지 수동 확인이 필요합니다.

## 문서 정리 (2026-12-15)

구현이 끝난 이슈(#32·#33·#34·#35·#36·#28) 상태를 문서에 반영했습니다. 코드 변경은 없습니다.

### README.md

- **낡은 문장 수정:** "현재는 로컬 실행 전용으로 사용합니다. 배포는 진행하지 않았으며 개발 서버는 `127.0.0.1`에만 연결됩니다." → 배포 주소(`https://daelim.minq.live/team2/`)와 `main` 머지 시 자동 배포로 바꿨습니다. 같은 파일 뒤쪽의 CI·배포 안내와 앞 문장이 서로 모순되고 있었습니다.
- 구현 범위에 나만의 카테고리, 팀 실시간 동기화(실행안 반영·충돌 감지·편집 중 표시)를 추가했습니다.
- "다시 뽑기" → "트리 초기화"로 바꿨습니다. 실제 화면 버튼이 트리 초기화이고, 서버 경로도 `DELETE /sessions/{id}/categories/{id}/words`입니다. `다시 뽑기`는 프리뷰 전용입니다.
- 코드 구성에 `src/realtime.ts`(STOMP 구독과 presence 전송)를 추가했습니다. 백엔드 연결 섹션에 카테고리 제약(1~20자·하위 3개·한 사람당 10개)과 팀 동시 편집 동작을 적었습니다.

### docs/결과 대비표-프론트.md

- **12/15 코드 기준 갱신**을 서두에 명시했습니다. 이번에 추가한 내용은 **브라우저로 다시 확인한 것이 아니라 프론트 `dev` 코드를 읽고 적었습니다.** 각 항목에 "(코드, 2026-12-15)"로 구분했습니다.
- **7번 실시간 동시 편집:** #36 반영. 충돌 감지(`baseVersions` → 409 `STALE_VERSION`, 충돌한 칸만 최신으로 교체하고 나머지 칸은 입력 보존)와 참여자 편집 중 표시(presence)를 적었습니다. 남은 것은 **화면 위 정확한 커서 위치 표시**와 **단어 트리 동시 수정**입니다.
- **8번 사용자 정의 카테고리:** #35 반영. 카테고리 만들기·수정·삭제를 적고 "안 함" → "일부"로 바꿨습니다. 남은 것은 **단어를 트리에 직접 넣는 기능**입니다(서버에 API 없음).
- **9번 히스토리:** #28 반영. 팀 세션 카드에 참여자 줄 표시(현재 명단 기준, 3명 이상이면 "외 N명").
- **10번 단어별 이유·개선 질문:** #34 반영. "일부" → "완료"로 바꿨습니다.
- **11번 사용성:** AI 키 필수화와 트리 하단 AI 키 안내를 추가했습니다.
- **5번 게스트 안내:** 백엔드 `GuestCleanupJob`이 마지막 활동 후 24시간이 지난 게스트 작업을 지우는 것을 확인했습니다. 다만 화면 문구("나가면 저장되지 않습니다", 서버 `Accounts.LOGIN_PROMPT`)에 24시간이 없으므로 여전히 "일부"로 둡니다. **프론트만 바꿀 수 있는 부분이 아니라 문구가 서버 상수에서 오므로, 안내를 고치려면 백엔드 `Accounts.LOGIN_PROMPT`도 함께 바꿔야 합니다.**
- "기획서에 없던 것" 표의 AI 모드(예시/실제) 표시 행을 deprecated로 표시했습니다(예시 모드 제거로 사라진 기능).

### 실행하지 못한 것

- 문서만 바꿨으므로 브라우저 확인은 하지 않았습니다.
- 백엔드 저장소 `docs/`의 읽기가 자동 모드에서 차단돼, 백엔드 결과 대비표와의 대조는 하지 못했습니다. 위 내용은 백엔드 Java 소스(`GuestCleanupJob`, `Accounts`, `CustomCategoryService`, `CategoryController`)와 프론트 코드로 확인했습니다.
- 이슈 #28·#32·#33·#34·#35·#36은 구현이 합쳐졌지만 **GitHub 이슈는 아직 OPEN**입니다. PR 본문의 `Closes #`는 `main`으로 머지돼야 자동으로 닫히는데, 지금은 `dev`로 머지되어 닫히지 않은 상태입니다.

## 참여자 커서 위치 표시 (2026-12-15)

이슈 #36의 마지막 조각인 **커서 위치 표시**를 넣었습니다. 브랜치는 `feat/participant-cursor` (기준 `dev`).

### 서버가 이미 하는 일

- `POST /app/sessions/{sessionId}/presence` 로 보낸 메시지 `{ resultId, itemKey?, state, cursor? }` 중 `cursor` 는 **칸 본문 안의 글자 위치(0~5000)** 입니다. 서버는 이 값을 그대로 다른 참여자에게 전달합니다(`PresenceController` → `PRESENCE` 이벤트).
- 프론트는 3차 작업에서 이 값을 **보내기만 하고**(`onSelect`·`onChange`에서 `selectionStart`), 화면에는 그리지 않았습니다.

### 프론트 변경

- `src/App.tsx`
  - `renderWithCursor(body, cursor, name)` — 본문을 줄 단위로 쪼개고, 커서 위치가 들어 있는 줄에만 그 글자 자리에 표시를 끼워 넣습니다.
  - 결과 화면을 **읽기 모드**로 볼 때, 그 칸을 고치는 팀원이 있으면(presence의 `state === "EDITING"`이고 `cursor` 값이 있을 때) 커서가 그려집니다. 커서 위에는 이름이 작은 라벨로 붙습니다.
  - 고치는 팀원이 여러 명이면 그중 한 명(마지막으로 갱신된 값)의 커서를 그립니다.
- `src/styles.css`
  - `.presence-cursor` — 본문 글자 사이에 꽂히는 2px 세로선. `.presence-cursor-name` — 그 위의 이름 라벨.

### 판단한 부분

- **커서를 "칸 안에" 표시했습니다.** 3차에서 "화면 위 정확한 위치"를 포기했던 것은 textarea 의 글자 좌표 계산이 필요해서였는데, 읽기 모드에서는 좌표 계산이 필요 없습니다. 서버가 준 `cursor` 가 글자 위치이고 본문이 그대로 있으므로, 그 인덱스 위치에 표시를 끼워 넣으면 됩니다.
- **편집 모드에는 그리지 않습니다.** 편집 모드에서는 각자 textarea 를 직접 고치는 중이므로 팀원 커서를 겹쳐 그릴 이유가 없습니다.
- **단어 트리(캔버스) 동시 수정은 이미 하고 있었습니다.** `TREE_EXPANDED`·`TREE_RESET`·`WORDS_PINNED` 이벤트를 프론트가 받고(`src/App.tsx`), 트리를 조용히 다시 불러옵니다(`src/TreeCanvas.tsx`의 `liveKey`). 이 기능은 2026-10-20 커밋 `d7c60d5`부터 있었습니다. 이슈 #36 본문이 "캔버스 동시 수정은 서버에도 없음, 범위 밖"이라고 적었지만 서버(`WordTreeService`·`PinService`)와 프론트 양쪽 다 구현돼 있는 상태였습니다. **이번에 새로 고친 것은 커서 위치 표시뿐입니다.**

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. 자산 주소가 `/team2/assets/…`이고 루트 `/assets/` 참조 0개입니다.
- `git diff --check` 통과.
- 커서 위치 계산 자가 점검 12개 항목 통과(한 줄·두 줄·세 줄·빈 줄 포함·커서 0·범위 초과·음수·빈 본문·줄바꿈 경계).

### 실행하지 못한 것

- **두 브라우저로 커서가 실제로 팀원 쪽에 뜨는지 확인하지 못했습니다.** 서버 규격과 계산 로직은 확인했지만 STOMP 송수신은 브라우저에서 확인하지 못했습니다.
- 읽기 모드에서 팀원이 고치는 칸을 보고 있을 때 커서가 그려지는지, 이름 라벨이 본문 위쪽에 겹치지 않는지 수동 확인이 필요합니다.
- 팀원이 여러 명일 때 마지막 값만 그려지는 점(전부 그리지 않음)이 마음에 안 들면 바꿀 수 있습니다.

## 데스크톱 사이드바 히스토리 잘림 (2026-12-15)

화면 높이가 줄어들면 데스크톱 사이드바의 히스토리가 잘려 보이고 스크롤도 안 되는 문제를 고쳤습니다. 브랜치는 `fix/sidebar-history-overflow` (기준 `main`).

### 원인

높이·overflow 설정이 세 군데 맞물려 있었습니다.

- `.session-side`에 `overflow: hidden` — 사이드바가 화면 높이보다 커지면 그 아래는 무조건 잘립니다.
- `.side-history`에 `overflow: hidden` — 히스토리 목록 자체도 넘치면 잘립니다.
- `.category-cards`에 `max-height: 45dvh; overflow-y: auto` (4차 작업에서 추가) — 카테고리 블록이 화면 높이의 45%까지 늘어나면서 그 아래 히스토리 영역을 밀어냅니다.

히스토리는 최대 6개(`slice(0, 6)`), 항목당 24px + gap 16px로 약 216px을 차지합니다. 카테고리 블록이 커진 상태에서 창 높이를 줄이면 이 216px이 사이드바 바깥으로 밀려나 잘렸습니다.

### 변경 (C안: 사이드바 전체 스크롤)

`src/styles.css`의 데스크톱 미디어 블록(`@media (min-width: 768px)`) 안 세 곳만 바꿨습니다. JS 변경은 없습니다.

- `.session-side`: `overflow: hidden` → `overflow-y: auto; overflow-x: hidden; scrollbar-width: thin`. **사이드바 전체가 스크롤됩니다.**
- `.category-cards`: `max-height: 45dvh; overflow-y: auto` 제거, `flex: none` 추가. **카테고리만 따로 스크롤시키면 스크롤바가 두 개 생기므로**, 사이드바 스크롤 하나로 통일합니다.
- `.side-history`: `overflow: hidden` → `overflow: visible`. 목록을 자르지 않습니다.

### 판단한 부분

- **C안(사이드바 전체 스크롤)을 사용자가 골랐습니다.** 히스토리 영역만 따로 스크롤하는 A안 대신, 프로필·카테고리·히스토리가 한 스크롤로 움직입니다.
- **`.session`의 `min-height: 520px`는 그대로 뒀습니다.** 창 높이가 592px(72+520)보다 낮아지면 페이지 자체에 스크롤이 생기는데, 이건 사이드바 내부 스크롤과는 별개 동작이라 함께 고치지 않았습니다.
- **모바일에는 영향이 없습니다.** `.session-side`가 `desktop-only`라 모바일에서는 아예 렌더링되지 않습니다. 세 규칙 모두 데스크톱 미디어 블록 안입니다.

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과.
- `git diff --check` 통과.
- 세 규칙이 모두 데스크톱 미디어 블록(2772~3029) 안에 있고, 모바일 `.desktop-only { display: none }` 규칙이 있는 것을 확인했습니다.

### 실행하지 못한 것

- **브라우저에서 실제로 스크롤되는지 확인하지 못했습니다.** 창 높이를 600 / 700 / 900px로 줄여가며 히스토리 6개가 모두 보이는지, 넘칠 때 사이드바 내부에서 스크롤되는지 수동 확인이 필요합니다.
- 카테고리를 여러 개(10개 한도까지) 만들었을 때 사이드바 전체가 길어지는 동작도 수동 확인이 필요합니다.

## 사이드바 스크롤바 숨김 + AI 키 발급 링크 안내 (2026-12-15)

### 1. 사이드바 스크롤바 숨김

**원인**: 데스크톱 사이드바를 전체 스크롤로 바꾼 뒤 `scrollbar-width: thin`을 적용했더니, 스크롤바가 차지하는 폭만큼 좌측 텍스트가 밀려 정렬이 어긋났습니다.

**변경** (`src/styles.css`, 데스크톱 미디어 블록):

- `.session-side`: `scrollbar-width: thin` → `none`, `-ms-overflow-style: none` 추가 (Firefox / 구형 Edge)
- `.session-side::-webkit-scrollbar { display: none; }` 추가 (Chrome / Safari)

**판단한 부분**

- `overflow-y: auto`는 그대로 두었습니다. 스크롤 **기능**은 유지하되 **표시**만 숨깁니다.
- 모바일에는 영향이 없습니다. `.session-side`가 `desktop-only`라 모바일에서는 렌더링되지 않습니다.

### 2. AI 키 발급 링크 안내문 추가

**변경** (`src/App.tsx`, AI 키 설정 모달의 `auth-description` 바로 아래):

- `Gemini API Key 발급 링크` (윗줄, 일반 텍스트)
- `<api key 발급 링크>` (아랫줄, `<a>` 하이퍼링크)

**의도**: 발급 페이지 주소는 사용자가 직접 `href`에 넣으려고 하므로, 지금은 `href=""` 빈 값과 표시 텍스트만 넣어 두었습니다. `target="_blank" rel="noreferrer"`는 이미 지정해 두었으니 주소만 채워 넣으면 됩니다.

**추가한 스타일** (`src/styles.css`):

- `.ai-key-guide`: 세로 배치 + 가운데 정렬, 13px / `--secondary`
- `.ai-key-guide-link`: `--accent` 색 + 밑줄, 긴 주소가 넘치지 않도록 `word-break: break-all`

### CLI 검증

- `npx tsc -b` 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과.
- `git diff --check` 통과.

### 실행하지 못한 것

- **브라우저에서 스크롤바가 안 보이는지 직접 확인하지 못했습니다.** 창 높이를 600 / 700 / 900px로 줄여 사이드바를 스크롤했을 때, 스크롤바가 표시되지 않고 텍스트 밀림이 없는지 수동 확인이 필요합니다.
- **AI 키 발급 링크를 눌러 실제로 이동하는지 확인하지 못했습니다.** `href`가 빈 값인 상태라 현재는 아무 동작도 하지 않습니다.

## 단어 트리 참여자 커서 + AI 키 설정 창 개선 (2026-12-16)

브랜치 `feat/word-tree-presence`(기준 `dev`). 이슈 #42(단어 트리 참여자 커서)와 AI 키 설정 창 UX 요청을 함께 처리했습니다.

### 1. 단어 트리에서도 팀원이 보고 있는 단어 표시 (이슈 #42)

**백엔드 확인**: 백엔드 PR #47이 dev에 머지돼 있어 바로 붙일 수 있었습니다.

- 보내기: 기존과 같은 통로 `SEND /app/sessions/{sessionId}/presence`에 `{ categoryId, wordId?, state }` (`resultId` 없음). 백엔드 `PresenceMessages.Message.isWord()`가 `resultId == null && categoryId != null`으로 구분합니다.
- 받기: `PRESENCE` 이벤트의 `data.scope`가 `"WORD"`면 단어 트리용(`userId`, `name`, `categoryId`, `wordId`, `word`, `state`, `expiresAt`), `"RESULT"`면 기존 결과물 커서.
- 처음 트리를 열 때: `GET /sessions/{sessionId}/categories/{categoryId}/presence` → 지금 그 분야 트리를 보는 팀원 목록.

**변경 파일**:

- `src/realtime.ts`: `PresenceMessage`에 `categoryId`·`wordId` 추가, `resultId`를 optional로 변경.
- `src/api.ts`: `WordPresence` 타입과 `wordPresence(sessionId, categoryId)` 추가.
- `src/App.tsx`:
  - `wordPresence` 상태를 `presence`(결과물 커서)와 **따로** 둡니다. `PRESENCE` 이벤트를 `scope`로 분기합니다.
  - 트리 화면 진입 시 `VIEWING`(categoryId만) 전송 + 초기 목록 조회, 이탈 시 `IDLE`.
  - 서버 TTL 30초에 맞춰 **20초 heartbeat**. 같은 단어·같은 상태면 다시 보내지 않고, heartbeat만 강제 재전송합니다(`force`).
  - 5초 간격 정리 타이머에서 만료된 결과물 커서와 단어 커서를 함께 지웁니다.
- `src/TreeCanvas.tsx`: `watchers`·`onWordPresence` prop을 받아 단어·가지 노드 hover/포커스로 `VIEWING`, 가지 뻗는 동안 `EDITING`를 알립니다. 단어 옆에 "OO님이 보는 중 / 고치는 중"을, 트리만 보는 팀원은 캔버스 라벨 아래에 보여 줍니다.
- `src/styles.css`: `.word-watchers`, `.tree-watchers` 스타일 추가.

### 2. AI 키 설정 창 닫기 버튼 + 발급 절차 아코디언

**변경** (`src/App.tsx`, `src/ui.tsx`, `src/styles.css`):

- 우측 상단 **닫기 버튼**을 항상 표시합니다(기존에는 키가 없을 때 숨겨져 있었습니다).
- "발급 및 적용방법"을 `<details>` 아코디언으로 접어 두었습니다. 펼치면 10단계 순서 목록이 나옵니다.
- `Modal`의 `dismissible` prop은 더 이상 쓰는 곳이 없어 제거했습니다. 배경 클릭·Esc로 모두 닫힙니다.
- 제목과 닫기 버튼을 `.ai-key-head`(sticky)로 묶어, 내용이 길어 스크롤해도 닫기 버튼이 항상 보입니다.
- **AI 키 게이트는 그대로**입니다. 키가 없으면 창은 닫을 수 있지만, 단어 뻗기·아이디어 생성·실행안 생성·보완은 요청을 보내지 않고 키 설정 창으로 안내합니다.

### CLI 검증

- `npx tsc -b` 통과.
- `npm run build`(타입 검사 + 빌드) 통과.
- `VITE_BASE=/team2/ VITE_API_BASE=/team2/api npx vite build` 통과. `dist/index.html`의 자산 주소가 `/team2/assets/…`입니다.
- `git diff --check` 통과.

### 브라우저 자동 검증 (로컬 `vite preview`, 1440×900 / 390×844)

- 키가 없는 상태로 열면 AI 키 설정 창이 뜨고 **닫기 버튼**이 보입니다.
- 닫기 버튼·Esc·배경 클릭 모두 창을 닫습니다. 닫은 뒤 배경 버튼("새로 시작하기")이 정상 동작하고 `inert`가 남지 않습니다.
- 아코디언을 누르면 `expanded=true`로 바뀌고 10단계 목록이 나옵니다.
- 모바일(390px)에서 아코디언을 펼치면 모달이 스크롤됩니다. 스크롤 후에도 제목과 닫기 버튼은 상단에 고정되고 서로 겹치지 않습니다(제목 right 257px vs 닫기 버튼 left 358px).
- 로그인 모달 등 다른 모달은 영향 없이 정상 동작합니다.

### 실행하지 못한 것

- **두 브라우저로 실제 단어 트리 커서를 확인하지 못했습니다.** 백엔드 dev 배포 반영이 선행되어야 하고, 로컬에 백엔드가 없습니다. 단어 옆 이름 표시, 20초 heartbeat, 30초 후 자동 삭제, 분야 이동 시 `IDLE`는 수동 검증이 필요합니다.
- 실제 Gemini 키 저장·연결 확인 흐름은 확인하지 못했습니다.
