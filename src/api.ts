// 백엔드(Spring Boot, /api) 호출. 개발 중에는 vite가 /api를 localhost:8080으로 넘긴다.
// 로그인하지 않았으면 게스트 토큰을 자동으로 받아 쓴다(로그인 없이 작업 가능).
// 로그인·가입할 때 게스트 토큰을 함께 보내면 게스트로 만든 결과가 계정 히스토리로 옮겨진다.

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? `${import.meta.env.BASE_URL}api`;
const AUTH_KEY = "treeplan.auth";
const GEMINI_KEY = "treeplan.geminiKey";
const GEMINI_CHECK = "treeplan.geminiCheck";

export type UserInfo = { id: number; email: string | null; name: string; guest: boolean };
type Auth = { accessToken: string; refreshToken: string; user: UserInfo };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** 서버가 함께 준 추가 정보 (예: 충돌 때의 최신 내용) */
    public data?: unknown,
  ) {
    super(message);
  }
}

let auth: Auth | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
  } catch {
    return null;
  }
})();
const listeners = new Set<(u: UserInfo | null) => void>();
/** 저장된 키가 거절됐을 때 알리는 구독자 (화면의 키 상태를 '확인 실패'로 바꾸는 데 쓴다) */
const invalidKeyListeners = new Set<() => void>();
function readStoredAuth(): Auth | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
  } catch {
    return null;
  }
}
// 다른 탭에서 로그인·갱신·로그아웃하면 이 탭도 따라간다
addEventListener("storage", (e) => {
  if (e.key !== AUTH_KEY) return;
  auth = readStoredAuth();
  listeners.forEach((l) => l(auth?.user ?? null));
});

function setAuth(next: Auth | null) {
  auth = next;
  try {
    if (next) localStorage.setItem(AUTH_KEY, JSON.stringify(next));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* 저장 공간이 없어도 이번 탭에서는 계속 동작 */
  }
  listeners.forEach((l) => l(next?.user ?? null));
}

export const currentUser = () => auth?.user ?? null;
/** 실시간 채널 연결용 현재 토큰 */
export const accessToken = () => auth?.accessToken;
/** 로그인한(게스트가 아닌) 사용자 이름 */
export const signedInName = () => (auth && !auth.user.guest ? auth.user.name : null);
export function onAuthChange(l: (u: UserInfo | null) => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** 저장된 AI 키가 거절되면 호출됨 */
export function onInvalidAiKey(l: () => void) {
  invalidKeyListeners.add(l);
  return () => {
    invalidKeyListeners.delete(l);
  };
}

let guestPromise: Promise<void> | null = null;
async function ensureAuth() {
  if (auth) return;
  guestPromise ??= raw("POST", "/auth/guest")
    .then((r) => setAuth(r as Auth))
    .finally(() => (guestPromise = null));
  await guestPromise;
}

/**
 * geminiKey 값이 true면 저장된 키를, 문자열이면 그 키를 그대로 헤더에 넣는다.
 * false면 키를 보내지 않는다(서버 기본 상태를 확인).
 */
async function raw(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
  geminiKey: string | boolean = false,
) {
  const key = typeof geminiKey === "boolean" ? (geminiKey ? readGeminiKey() : null) : geminiKey;
  if (key) {
    const target = new URL(BASE, location.href);
    const local = ["localhost", "127.0.0.1"].includes(target.hostname);
    if (target.protocol !== "https:" && !local) {
      throw new ApiError(0, "INSECURE_AI_KEY", "AI 키는 HTTPS 연결에서만 전송할 수 있어요.");
    }
  }
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(key ? { "X-Gemini-Key": key } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK", "서버에 연결하지 못했어요. 백엔드가 실행 중인지 확인해 주세요.");
  }
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    // 서버가 JSON 오류를 주지 않은 5xx = 개발 서버 프록시가 백엔드에 닿지 못한 경우가 대부분
    const unreachable = !data && res.status >= 500;
    const code = data?.code ?? (unreachable ? "NETWORK" : "HTTP_" + res.status);
    // 저장된 키로 한 AI 요청이 거절됐으면 화면의 키 상태를 '확인 실패'로 바꿉니다.
    if (code === "INVALID_AI_KEY" && geminiKey === true) {
      invalidKeyListeners.forEach((l) => l());
    }
    throw new ApiError(
      res.status,
      code,
      data?.message ??
        (unreachable
          ? "서버에 연결하지 못했어요. 백엔드가 실행 중인지 확인해 주세요."
          : "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."),
      data?.data,
    );
  }
  return data;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!auth) return false;
  // 다른 탭이 먼저 갱신했다면(갱신 토큰은 한 번만 쓸 수 있음) 저장소의 새 토큰을 그대로 쓴다
  const stored = readStoredAuth();
  if (stored && stored.accessToken !== auth.accessToken) {
    auth = stored;
    return true;
  }
  refreshing ??= raw("POST", "/auth/refresh", { refreshToken: auth.refreshToken })
    .then((r) => {
      setAuth(r as Auth);
      return true;
    })
    .catch(() => false)
    .finally(() => (refreshing = null));
  return refreshing;
}

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  geminiKey: string | boolean = false,
): Promise<T> {
  await ensureAuth();
  try {
    return (await raw(method, path, body, auth!.accessToken, geminiKey)) as T;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    if (!(await refresh())) {
      // 로그인이 만료됨: 게스트로 다시 시작
      setAuth(null);
      await ensureAuth();
    }
    return (await raw(method, path, body, auth!.accessToken, geminiKey)) as T;
  }
}

function readGeminiKey() {
  try {
    return localStorage.getItem(GEMINI_KEY)?.trim() || null;
  } catch {
    return null;
  }
}
export const hasGeminiKey = () => !!readGeminiKey();
/** 저장된 키 값(확인 요청의 헤더로만 씁니다) */
export const savedGeminiKey = () => readGeminiKey();
export const saveGeminiKey = (key: string) => localStorage.setItem(GEMINI_KEY, key);
export const deleteGeminiKey = () => localStorage.removeItem(GEMINI_KEY);

/** AI 키가 Gemini에 의해 거절됐는지 (저장된 키가 잘못된 경우) */
export const isInvalidAiKey = (e: unknown) => e instanceof ApiError && e.code === "INVALID_AI_KEY";

/** 키가 아예 없어서 AI 기능이 막힌 경우. 키가 틀린 게 아니라 없는 것이라 키 상태는 그대로 둔다 */
export const isAiKeyRequired = (e: unknown) => e instanceof ApiError && e.code === "AI_KEY_REQUIRED";

/** 팀원이 먼저 고쳐서 저장할 수 없는 경우 (409). 서버가 최신 내용을 함께 준다 */
export const isStaleVersion = (e: unknown) => e instanceof ApiError && e.code === "STALE_VERSION";
/** STALE_VERSION 오류에 붙어 온 최신 결과물 */
export type StaleVersionData = { staleItems?: string[]; current?: Result };
export const staleVersionData = (e: unknown): StaleVersionData | null =>
  e instanceof ApiError && e.data ? (e.data as StaleVersionData) : null;

/** 마지막으로 확인한 AI 키 상태(키 값은 저장하지 않습니다) */
export type AiCheckRecord = { state: "ok" | "failed"; mode?: string; source?: string };
export function readAiCheck(): AiCheckRecord | null {
  try {
    return JSON.parse(localStorage.getItem(GEMINI_CHECK) || "null");
  } catch {
    return null;
  }
}
export function writeAiCheck(record: AiCheckRecord | null) {
  try {
    if (record) localStorage.setItem(GEMINI_CHECK, JSON.stringify(record));
    else localStorage.removeItem(GEMINI_CHECK);
  } catch {
    /* 저장 공간이 없어도 이번 탭에서는 계속 동작 */
  }
}

/** 키 확인 응답: source가 REQUEST_KEY면 방금 보낸 키, SERVER_KEY면 서버 키, MOCK면 예시 모드 */
export type AiCheck = { aiEnabled: boolean; source: string; mode: string; wordMode?: string };
/**
 * 저장 전 확인도 할 수 있게 키 값을 헤더에 직접 넣습니다.
 * key를 주지 않으면 서버 기본 상태(서버 키 또는 예시 모드)를 확인합니다.
 */
export const checkAiKey = (key?: string | null) =>
  call<AiCheck>("POST", "/ai/key-check", undefined, key ?? false);

// ---------- 인증 ----------
export async function login(email: string, password: string) {
  await ensureAuth();
  setAuth((await raw("POST", "/auth/login", { email, password }, guestToken())) as Auth);
}
export async function signup(email: string, password: string, name: string) {
  await ensureAuth();
  setAuth((await raw("POST", "/auth/signup", { email, password, name }, guestToken())) as Auth);
}
export const passwordReset = (email: string) => raw("POST", "/auth/password-reset", { email });
export function logout() {
  setAuth(null);
}
/** 게스트 작업을 계정으로 옮기려면 게스트 토큰을 함께 보낸다 */
const guestToken = () => (auth?.user.guest ? auth.accessToken : undefined);

// ---------- 타입 ----------
export type CategoryDto = { id: number; name: string; slug: string; custom?: boolean };
/** POST/PATCH /categories 응답. roots는 하위 카테고리 3개 */
export type CategoryDetail = { id: number; name: string; slug: string; custom: boolean; roots: { id: number; text: string }[] };
export type WordDto = { id: number; text: string; children: WordDto[] };
/** wordCount: 뻗은 단어 수, expandCount: 뻗은 횟수, remaining: 더 뻗을 수 있는 횟수 */
export type WordGroup = { id: number; text: string; wordCount: number; expandCount: number; remaining: number; children: WordDto[] };
export type WordTree = { categoryId: number; name: string; wordCount: number; maxExpandsPerRoot: number; groups: WordGroup[]; pinned: string[] };
type PinsResponse = { categoryId: number; pinned: string[] };
export type Expand = { parentId: number; rootId: number; words: WordDto[]; rootWordCount: number; expandCount: number; remaining: number; aiMode: string };
/** online: 지금 실시간 채널에 붙어 있는지. 명단(참여 여부)과는 별개 */
export type Member = { userId: number; name: string; role: "OWNER" | "MEMBER"; joinedAt: string; online?: boolean };
export type SessionInfo = {
  sessionId: number;
  name: string;
  teamCode: string | null;
  status: string;
  members: Member[];
  myRole: "OWNER" | "MEMBER";
  lastActivityAt: string;
};
export type Draw = { drawId: number; categoryId: number; words: string[]; attemptNo: number };
export type Idea = {
  ideaId: number;
  drawId: number;
  categoryName: string;
  words: string[];
  title: string | null;
  summary: string | null;
  status: "GENERATING" | "SUCCESS" | "FAILED";
  failureReason: string | null;
  resultId: number | null;
  aiMode: string;
};
export type ResultItem = { key: string; label: string; description: string; content: string };
export type Result = {
  resultId: number;
  ideaId: number;
  sessionId: number;
  title: string;
  ideaSummary: string;
  categoryId: number;
  categoryName: string;
  words: string[];
  items: ResultItem[];
  status: "GENERATING" | "SUCCESS" | "FAILED";
  failureReason: string | null;
  edited: boolean;
  createdAt: string;
  updatedAt: string;
  authorName: string;
  canDelete: boolean;
  notice: string | null;
  aiMode: string;
  saved: boolean;
  loginPrompt: string | null;
  /** 항목별 수정 횟수. 화면이 마지막으로 본 값(기준 버전) */
  itemVersions?: Record<string, number>;
  /** 단어별 연결 이유. 예전에 만든 결과물은 비어 있을 수 있다 */
  wordReasons?: { word: string; reason: string }[];
  /** 아이디어를 더 발전시키는 개선 질문. 없으면 화면에서 숨긴다 */
  improvementQuestions?: string[];
};
export type HistoryItem = {
  type: "RESULT" | "IDEA";
  id: number;
  sessionId: number;
  sessionName: string;
  teamSession: boolean;
  title: string;
  summary: string | null;
  words: string[];
  categoryId: number;
  categoryName: string;
  at: string;
  resultId: number | null;
  canDelete: boolean;
  /** 그 세션에 함께 있던 참여자 (입장 순). 팀이 아니면 한 명뿐이다 */
  members?: { userId: number; name: string; role: "OWNER" | "MEMBER" }[];
};

// ---------- 화면별 요청 ----------
export const categories = () => call<CategoryDto[]>("GET", "/categories");
/** 나만의 카테고리 만들기. 로그인한 사용자만 (게스트는 403 LOGIN_REQUIRED) */
export const createCategory = (name: string, roots: string[]) =>
  call<CategoryDetail>("POST", "/categories", { name, roots });
/** 만든 카테고리 수정. 하위 카테고리 이름도 같이 바뀐다 */
export const updateCategory = (id: number, name: string, roots: string[]) =>
  call<CategoryDetail>("PATCH", `/categories/${id}`, { name, roots });
/** 만든 카테고리 삭제. 목록에서만 숨겨지고 이전 아이디어·결과물은 그대로 남는다 */
export const deleteCategory = (id: number) => call<void>("DELETE", `/categories/${id}`);
/** 카테고리의 하위 카테고리 3개만 읽는다 (수정 화면용. 세션 없이 불러온다) */
export const categoryRoots = (id: number) => call<WordTree>("GET", `/categories/${id}/words`);
export const wordTree = (categoryId: number, sessionId: number) =>
  call<WordTree>("GET", `/categories/${categoryId}/words?sessionId=${sessionId}`);
/** keepPinned가 true면 서버에 저장된 팀 공용 고정 단어를 남기고 나머지만 지운다 */
export const resetTree = (sessionId: number, categoryId: number, keepPinned = false) =>
  call<{ categoryId: number; deleted: number; kept: string[]; pinned: string[] }>(
    "DELETE",
    `/sessions/${sessionId}/categories/${categoryId}/words${keepPinned ? "?keepPinned=true" : ""}`,
  );
export const pinWord = (sessionId: number, categoryId: number, word: string) =>
  call<PinsResponse>("POST", `/sessions/${sessionId}/categories/${categoryId}/pins`, { word });
export const unpinWord = (sessionId: number, categoryId: number, word: string) =>
  call<PinsResponse>("DELETE", `/sessions/${sessionId}/categories/${categoryId}/pins?word=${encodeURIComponent(word)}`);
export const expand = (nodeId: number, sessionId: number, count = 3) =>
  call<Expand>("POST", `/words/${nodeId}/expand`, { sessionId, count }, true);
/** 지금 그 분야 트리를 보고 있는 팀원 (wordId 가 없으면 트리만 보는 중) */
export type WordPresence = {
  userId: number;
  name: string;
  categoryId: number;
  wordId: number | null;
  word: string | null;
  state: string;
  expiresAt: string;
};
export const wordPresence = (sessionId: number, categoryId: number) =>
  call<WordPresence[]>("GET", `/sessions/${sessionId}/categories/${categoryId}/presence`);

export const createSession = (name: string) => call<{ sessionId: number; name: string; teamCode: string | null }>("POST", "/sessions", { name });
export const joinSession = (teamCode: string) => call<{ sessionId: number; name: string }>("POST", "/sessions/join", { teamCode });
export const sessionInfo = (id: number) => call<SessionInfo>("GET", `/sessions/${id}`);

export const draw = (sessionId: number, categoryId: number, fixedWords: string[] = []) =>
  call<Draw>("POST", `/sessions/${sessionId}/draws`, { categoryIds: [categoryId], fixedWords });
export const generateIdea = (drawId: number) => call<Idea>("POST", `/draws/${drawId}/idea`, undefined, true);
export const createResult = (ideaId: number) => call<Result>("POST", `/ideas/${ideaId}/result`, undefined, true);
// 결과를 읽고 고칠 때도 저장된 키를 헤더로 보내야 서버가 'mock'이 아닌 실제 사용 방식으로 aiMode를 계산한다
export const getResult = (id: number) => call<Result>("GET", `/results/${id}`, undefined, true);
/**
 * 결과물 항목을 고친다.
 * baseVersions 는 화면이 마지막으로 본 항목별 수정 횟수다. 그 사이 팀원이 고친 항목이 있으면
 * 서버가 409 STALE_VERSION 으로 거절하고 최신 내용을 함께 준다. 보내지 않으면 마지막 저장이 이긴다.
 */
export const updateResult = (
  id: number,
  items: Record<string, string>,
  baseVersions?: Record<string, number>,
) => call<Result>("PATCH", `/results/${id}`, { items, baseVersions }, true);
export const regenerate = (id: number, feedback: string) =>
  call<Result>("POST", `/results/${id}/regenerate`, { feedback }, true);
export const deleteResult = (id: number) => call<{ success: boolean }>("DELETE", `/results/${id}`);
export const history = (q: string, categoryId: number | null) =>
  call<{ items: HistoryItem[]; nextCursor: string | null }>(
    "GET",
    `/history?q=${encodeURIComponent(q)}${categoryId ? `&categoryId=${categoryId}` : ""}`,
  );

/** 서버에서 만든 PDF·TXT·MD 파일을 내려받는다 */
export async function exportResult(id: number, format: "pdf" | "txt" | "md", fallbackName: string) {
  await ensureAuth();
  const res = await fetch(`${BASE}/results/${id}/export?format=${format}`, {
    headers: { Authorization: "Bearer " + auth!.accessToken },
  });
  if (!res.ok) {
    const data = safeJson(await res.text());
    throw new ApiError(res.status, data?.code ?? "EXPORT", data?.message ?? "내보내기에 실패했어요.");
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") || "";
  const m = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const name = m ? decodeURIComponent(m[1]) : `${fallbackName}.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
