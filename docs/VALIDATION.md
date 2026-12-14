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
