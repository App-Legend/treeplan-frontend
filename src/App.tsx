import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Button, Close, Icon, Logo, Modal, Numbered, asset } from "./ui";
import TreeCanvas from "./TreeCanvas";
import TreeCanvasPreview from "./TreeCanvasPreview";
import * as api from "./api";
import { subscribeSession } from "./realtime";
import type { PresenceMessage, SessionSubscription } from "./realtime";
import {
  categories,
  initialSession,
  makePlan,
  MEMBER_COLORS,
  onlineMemberCount,
  readLocal,
  sampleHistory,
  samplePlan,
  screenList,
  withMemberOnline,
  writeLocal,
} from "./data";
import type { Category, Plan, Session } from "./data";
type Overlay =
  | "login"
  | "signup"
  | "reset"
  | "idea"
  | "loading"
  | "history"
  | "members"
  | "delete"
  | "save"
  | "treeReset"
  | "aiKey"
  | "category"
  | null;
const go = (path: string) => {
  location.hash = path;
};
const errorText = (e: unknown) =>
  e instanceof api.ApiError ? e.message : "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
/** AI 키 상태: unset 키 없음 / ok 연결됨 / failed 확인 실패 / unknown 아직 확인 안 함 */
type AiKeyState = { state: "unset" | "ok" | "failed" | "unknown"; mode?: string; source?: string };
const aiKeyLabel = (a: AiKeyState) =>
  a.state === "failed"
    ? "AI 키 확인 실패"
    : a.state === "unknown"
      ? "AI 키 확인 필요"
      : a.source === "SERVER_KEY"
        ? "AI 사용 중(서버 키)"
        : a.state === "ok"
          ? "AI 키 연결됨"
          : "AI 키 필요";
/** "gemini:모델이름" → "모델이름" */
const aiModel = (mode?: string) => (mode?.startsWith("gemini:") ? mode.slice(7) : mode || "");
/** 상태 점 색: 연결됨(보라) / 확인 실패(빨강) / 그 외(회색) */
const aiKeyDot = (a: AiKeyState) =>
  a.state === "ok" ? "configured" : a.state === "failed" ? "failed" : "";
const initialAiKey = (): AiKeyState => {
  const saved = api.readAiCheck();
  if (api.hasGeminiKey()) {
    // 저장돼 있지만 확인 기록이 없으면 아직 쓸 수 있는지 알 수 없다
    if (!saved) return { state: "unknown" };
    return { state: saved.state, mode: saved.mode, source: saved.source };
  }
  // 키가 없으면 서버 키 설정 여부와 무관하게 '키 필요'로 본다 (사용자 키가 있어야 쓸 수 있다)
  return { state: "unset" };
};
/** 서버 결과물 → 화면의 Plan 형식 */
function toPlan(r: api.Result): Plan {
  return {
    id: String(r.resultId),
    resultId: r.resultId,
    resultSessionId: r.sessionId,
    title: r.title,
    category: r.categoryName as Category,
    categoryId: r.categoryId,
    words: r.words,
    summary: r.ideaSummary,
    sections: r.items.map((i) => ({ title: i.label, body: i.content })),
    keys: r.items.map((i) => i.key),
    created: r.createdAt,
    saved: r.saved,
    loginPrompt: r.loginPrompt,
    canDelete: r.canDelete,
    author: r.authorName,
    aiMode: r.aiMode,
    versions: r.itemVersions,
    wordReasons: r.wordReasons,
    improvementQuestions: r.improvementQuestions,
  };
}
/** RESULT_UPDATED 알림의 items 한 칸 */
type ResultUpdateItem = { content?: string; version?: number };
/** 팀원이 고친 칸을 화면 상태에 반영한다 (바뀐 칸만, 버전도 함께) */
function applyResultUpdate(p: Plan, items: Record<string, ResultUpdateItem>): Plan {
  return {
    ...p,
    sections: p.sections.map((s, i) => {
      const k = p.keys?.[i];
      const it = k ? items[k] : undefined;
      return it && typeof it.content === "string" ? { ...s, body: it.content } : s;
    }),
    versions: Object.entries(items).reduce(
      (v, [k, it]) => (typeof it.version === "number" ? { ...v, [k]: it.version } : v),
      { ...p.versions },
    ),
  };
}
/** 팀원 커서(글자 위치)에 맞춰 본문을 잘라 그 자리에 표시를 넣는다. 읽기 모드 전용 */
function renderWithCursor(body: string, cursor: number, name: string) {
  const at = Math.min(Math.max(cursor, 0), body.length);
  // 커서가 어느 줄 몇 번째 글자인지 세서, 그 줄 앞뒤로 자른다
  const lines = body.split("\n");
  let seen = 0;
  return lines.map((line, n) => {
    const start = seen;
    seen += line.length + 1; // 줄바꿈 1자
    const hit = at >= start && at <= start + line.length;
    if (!hit) return <p key={n}>{line}</p>;
    const offset = Math.min(at - start, line.length);
    return (
      <p key={n}>
        {line.slice(0, offset)}
        <span className="presence-cursor" title={`${name}님이 고치는 위치`}>
          <span className="presence-cursor-name">{name}</span>
        </span>
        {line.slice(offset)}
      </p>
    );
  });
}
type IdeaView = {
  ideaId?: number;
  title: string;
  summary: string;
  status: "GENERATING" | "SUCCESS" | "FAILED";
  failure?: string | null;
  words: string[];
  aiMode?: string;
  /** AI 키 문제(거절 또는 없음)로 실패한 경우 */
  invalidKey?: boolean;
};
const dateLabel = (s: string, short = false) => {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()}${short ? "" : ` ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`}`;
};
function startForPreview(id: string): Session {
  const s = initialSession();
  if (["07", "08", "09", "10", "11", "19"].includes(id))
    s.category = "음식 개발";
  if (["08", "09", "10", "11", "19"].includes(id)) s.expanded = true;
  if (["09", "10", "11", "19"].includes(id))
    s.words = ["흑임자", "쑥", "고구마"];
  s.team = ["21", "22", "22-1"].includes(id);
  return s;
}
export default function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const h = () => setRoute(location.hash.slice(1) || "/");
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  return (
    <Experience
      key={route.startsWith("/preview/") ? route : "app"}
      route={route}
    />
  );
}
function Experience({ route }: { route: string }) {
  const preview = route.startsWith("/preview/") ? route.split("/")[2] : "";
  const [user, setUser] = useState<string | null>(() =>
    preview
      ? !["01", "02", "03", "04", "20", "25", "26"].includes(preview)
        ? "김방장"
        : null
      : api.signedInName(),
  );
  const [session, setSession] = useState<Session>(() =>
    preview ? startForPreview(preview) : readLocal("session", initialSession()),
  );
  const [plans, setPlans] = useState<Plan[]>(() =>
    readLocal("plans", sampleHistory),
  );
  const [overlay, setOverlay] = useState<Overlay>(
    () =>
      (
        ({
          "02": "login",
          "03": "reset",
          "04": "signup",
          "10": "loading",
          "11": "idea",
          "18": "delete",
          "19": "history",
          "22-1": "members",
        }) as Record<string, Overlay>
      )[preview] || null,
  );
  const [code, setCode] = useState(preview === "20" ? "GTV6YV" : "");
  const [codeError, setCodeError] = useState("");
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState(
    preview === "21"
      ? "김방장님의 세션에 입장했어요."
      : preview === "22"
        ? "이팀원님이 입장했어요."
        : preview === "16"
          ? "실행안을 보완했어요. 바뀐 부분은 초록색으로 표시돼요."
          : preview === "17"
            ? "내보내기 형식을 선택하면 파일을 저장할 수 있어요."
            : "",
  );
  const [draft, setDraft] = useState<Plan>(samplePlan);
  /** 토스트에 붙일 추가 동작 (예: AI 키 설정 화면 열기) */
  const [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null);
  const [mode, setMode] = useState<"view" | "edit" | "refine">(
    preview === "14" ? "edit" : preview === "15" ? "refine" : "view",
  );
  const [edit, setEdit] = useState<Plan>(samplePlan);
  const [request, setRequest] = useState("");
  const [refining, setRefining] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("전체");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 실시간 알림 콜백이 오래된 상태를 보지 않도록 현재 편집 여부·결과를 ref로 유지한다 */
  const editingRef = useRef(false);
  const resultRef = useRef<Plan | undefined>(undefined);
  /** 편집 중에 팀원이 고친 칸이 있으면 편집이 끝난 뒤 서버에서 다시 불러온다 */
  const staleRef = useRef(false);
  const [returnAfterLogin, setReturnAfterLogin] = useState(false);
  const [catIds, setCatIds] = useState<Record<string, number>>({});
  /** 서버 카테고리 전체 목록. custom=true인 것이 내가 만든 것 (로그인 시에만 옴) */
  const [catList, setCatList] = useState<api.CategoryDto[]>([]);
  /** 카테고리 창이 수정 모드인지 (null이면 새로 만들기) */
  const [editingCategory, setEditingCategory] = useState<api.CategoryDto | null>(null);
  /** 화면에 보여줄 분야 이름 목록. 서버 목록을 쓰고, 못 받아오면 기본 3개만 보인다 */
  const categoryNames = catList.length ? catList.map((c) => c.name) : categories;
  const [idea, setIdea] = useState<IdeaView | null>(null);
  const [serverResult, setServerResult] = useState<Plan | null>(null);
  const [resultLoading, setResultLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<api.HistoryItem[] | null>(null);
  const [working, setWorking] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  /** 팀원 알림이 오면 늘려서 트리를 다시 불러오게 한다 */
  const [liveKey, setLiveKey] = useState(0);
  /** 다른 참여자가 지금 보거나 고치는 항목 (커서 표시용) */
  const [presence, setPresence] = useState<Record<number, { name: string; itemKey?: string; state: string; cursor?: number; expiresAt?: string }>>({});
  /** 단어 트리에서 보고 있는 팀원 (사용자 ID → 정보). 결과물 커서와는 따로 둔다 */
  const [wordPresence, setWordPresence] = useState<Record<number, api.WordPresence>>({});
  const subscriptionRef = useRef<SessionSubscription | null>(null);
  /** 마지막으로 알리려던 커서 상태. 구독이 아직 없을 때도 잃지 않게 보관한다 */
  const presenceSentRef = useRef<PresenceMessage | null>(null);
  /** 단어 트리에서 내가 지금 보고 있는 곳 (heartbeat 로 다시 보낼 때 쓴다) */
  const wordPresenceSentRef = useRef<{ categoryId: number; wordId?: number; state: string } | null>(null);
  /** 트리 초기화할 때 고정한 단어를 남길지 */
  const [keepFixed, setKeepFixed] = useState(true);
  const [hasGeminiKey, setHasGeminiKey] = useState(api.hasGeminiKey);
  /** AI 키 상태: unset 키 없음 / ok 연결됨 / failed 확인 실패 */
  const [aiKey, setAiKey] = useState<AiKeyState>(initialAiKey);
  /** 사용자 키가 없으면 AI를 쓸 수 없다. 설정 창을 띄우지만 닫을 수는 있다 */
  const needKey = !preview && !hasGeminiKey;
  // AI 요청에서 저장된 키가 거절되면 모든 화면에서 상태를 '확인 실패'로 바꾼다
  useEffect(
    () =>
      api.onInvalidAiKey(() => {
        api.writeAiCheck({ state: "failed" });
        setAiKey((a) => ({ ...a, state: "failed" }));
      }),
    [],
  );
  /** AI가 실제로 성공하면 응답의 aiMode("gemini:…" / "mock")로 키 상태를 맞춘다 */
  const noteAiMode = (aiMode: string) => {
    if (!aiMode) return;
    if (aiMode === "mock") {
      // 키를 연결했어도 예시 결과가 오면 키가 안 쓰인 것
      if (hasGeminiKey) {
        setAiKey((a) => ({ ...a, state: "failed" }));
        api.writeAiCheck({ state: "failed" });
      } else {
        setAiKey({ state: "unset" });
        api.writeAiCheck(null);
      }
      return;
    }
    const source = hasGeminiKey ? "REQUEST_KEY" : "SERVER_KEY";
    setAiKey({ state: "ok", mode: aiMode, source });
    api.writeAiCheck({ state: "ok", mode: aiMode, source });
  };
  const page = preview
    ? ["01", "02", "03", "04", "05", "20"].includes(preview)
      ? "home"
      : ["13", "14", "15", "16", "17", "18"].includes(preview)
        ? "result"
        : preview === "25"
          ? "404"
          : preview === "26"
            ? "401"
            : "session"
    : route === "/"
      ? "home"
      : route === "/session"
        ? "session"
        : route.startsWith("/result/")
          ? "result"
          : route === "/401"
            ? "401"
            : route === "/screens"
              ? "screens"
              : route === "/responsive"
                ? "responsive"
                : "404";
  const resultId = route.split("/")[2];
  const result = preview
    ? preview === "16"
      ? {
          ...samplePlan,
          refined:
            "1주차 재료 비율 테스트 → 2주차 굽는 시간 조정 → 3주차 시식 피드백 반영",
        }
      : draft
    : serverResult && serverResult.id === resultId
      ? serverResult
      : undefined;
  // 실시간 알림 핸들러가 최신 상태를 보도록 ref 동기화
  editingRef.current = page === "result" && mode === "edit";
  resultRef.current = page === "result" ? result : undefined;
  /** 팀원에게 내가 지금 보거나 고치는 항목을 알린다 */
  function sendPresence(message: PresenceMessage) {
    presenceSentRef.current = message;
    subscriptionRef.current?.sendPresence(message);
  }
  /** 단어 트리에서 내가 보고 있는 곳을 알린다. 같은 단어·같은 상태면 다시 보내지 않는다 (heartbeat 는 force 로 다시 보낸다) */
  function sendWordPresence(categoryId: number, wordId: number | undefined, state: "VIEWING" | "EDITING" | "IDLE", force = false) {
    const last = wordPresenceSentRef.current;
    if (!force && last && last.categoryId === categoryId && last.wordId === wordId && last.state === state) return;
    wordPresenceSentRef.current = { categoryId, wordId, state };
    subscriptionRef.current?.sendPresence({ categoryId, wordId, state });
  }
  const notify = (message: string, action?: { label: string; run: () => void }) => {
    setToast(message);
    setToastAction(action ?? null);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setToast("");
      setToastAction(null);
    }, 4500);
  };
  /** AI 요청이 키 문제(400 INVALID_AI_KEY / AI_KEY_REQUIRED)로 실패했을 때 설정 창으로 안내 */
  const aiError = (e: unknown, fallback: string) => {
    // 키가 없는 것은 틀린 게 아니므로 상태를 '확인 실패'로 바꾸지 않는다
    if (api.isAiKeyRequired(e))
      return notify(errorText(e) || fallback, {
        label: "AI 키 설정",
        run: () => setOverlay("aiKey"),
      });
    if (!api.isInvalidAiKey(e)) return notify(errorText(e));
    api.writeAiCheck({ state: "failed" });
    setAiKey((a) => ({ ...a, state: "failed" }));
    notify(errorText(e) || fallback, {
      label: "AI 키 설정",
      run: () => setOverlay("aiKey"),
    });
  };
  const updateSession = (s: Session) => {
    setSession(s);
    if (!preview && !writeLocal("session", s))
      notify(
        "브라우저 저장 공간이 부족해 새로고침 후에는 변경 내용이 유지되지 않을 수 있어요.",
      );
  };
  const updatePlans = (next: Plan[]) => {
    setPlans(next);
    if (!writeLocal("plans", next))
      notify("브라우저 저장 공간이 부족해 파일로 내보내기를 권장해요.");
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  useEffect(() => {
    setOverlay(null);
    setMenu(false);
    setMode("view");
    window.scrollTo(0, 0);
  }, [route]);
  // 키가 없으면 AI 키 설정 창을 띄운다. 닫을 수는 있지만 AI 기능은 키 없이는 막는다
  useEffect(() => {
    if (!needKey) return;
    setOverlay("aiKey");
  }, [needKey]);
  // Preview states are restored after the route lifecycle above, without changing persisted data.
  useEffect(() => {
    if (preview) {
      setOverlay(
        (
          {
            "02": "login",
            "03": "reset",
            "04": "signup",
            "10": "loading",
            "11": "idea",
            "18": "delete",
            "19": "history",
            "22-1": "members",
          } as Record<string, Overlay>
        )[preview] || null,
      );
      setMode(preview === "14" ? "edit" : preview === "15" ? "refine" : "view");
    }
  }, [preview]);
  useEffect(() => {
    if (page === "result" && result) setDraft(result);
  }, [page, resultId]);
  useEffect(() => {
    if (preview) return;
    // 로그인하면 내가 만든 카테고리가 목록에 새로 뜨므로 다시 불러온다
    const off = api.onAuthChange((u) => {
      setUser(u && !u.guest ? u.name : null);
      api
        .categories()
        .then((cs) => {
          setCatIds(Object.fromEntries(cs.map((c) => [c.name, c.id])));
          setCatList(cs);
        })
        .catch(() => {});
    });
    // 서버가 아직 안 떠 있으면 카테고리 목록을 3초마다 다시 받아 온다
    let retry: ReturnType<typeof setTimeout> | undefined;
    const loadCategories = () =>
      api
        .categories()
        .then((cs) => {
          setCatIds(Object.fromEntries(cs.map((c) => [c.name, c.id])));
          setCatList(cs);
        })
        .catch(() => {
          retry = setTimeout(loadCategories, 3000);
        });
    loadCategories();
    return () => {
      off();
      if (retry) clearTimeout(retry);
    };
  }, []);
  // 세션 화면에 왔는데 서버 세션이 없으면(처음·이전 데모 데이터) 새로 만든다. 있으면 참여자·팀 코드를 갱신한다.
  useEffect(() => {
    if (preview || page !== "session") return;
    if (!session.sessionId) {
      newSession();
      return;
    }
    refreshSession(session.sessionId).catch(() => {
      // 이전 세션에 들어갈 수 없으면(로그인 정보가 바뀜 등) 알리고 새로 시작한다
      notify("이전 세션을 불러오지 못해 새 세션으로 시작했어요.");
      newSession();
    });
  }, [page]);
  useEffect(() => {
    if (preview || page !== "result" || !resultId) return;
    setResultLoading(true);
    api
      .getResult(Number(resultId))
      .then((r) => setServerResult(toPlan(r)))
      .catch((e) => {
        setServerResult(null);
        notify(errorText(e));
      })
      .finally(() => setResultLoading(false));
  }, [page, resultId, user]);
  // 결과물을 보고 있으면 팀원에게 알린다. 화면을 떠나면 상태를 지운다
  useEffect(() => {
    if (preview || page !== "result" || !result?.resultId) return;
    sendPresence({ resultId: result.resultId, state: "VIEWING" });
    return () => {
      sendPresence({ resultId: result.resultId!, state: "IDLE" });
    };
  }, [page, result?.resultId]);
  // 단어 트리를 열어 두는 동안 팀원에게 알리고, 트리를 떠나면 지운다.
  // 서버는 30초 뒤에 지우므로 20초마다 다시 알린다. 분야가 바뀌면 이전 분야는 IDLE 로 둔다.
  useEffect(() => {
    if (preview || page !== "session" || !session.sessionId || !session.categoryId) return;
    const sid = session.sessionId;
    const cid = session.categoryId;
    wordPresenceSentRef.current = null;
    sendWordPresence(cid, undefined, "VIEWING");
    // 트리를 열 때 이미 보고 있는 팀원 목록을 받는다
    api
      .wordPresence(sid, cid)
      .then((list) => {
        const me = api.currentUser()?.id;
        setWordPresence((prev) => {
          const next = { ...prev };
          for (const p of list) if (p.userId !== me) next[p.userId] = p;
          return next;
        });
      })
      .catch(() => {});
    const heartbeat = setInterval(() => {
      const last = wordPresenceSentRef.current;
      const wordId = last?.categoryId === cid ? last.wordId : undefined;
      const state = last?.categoryId === cid ? (last.state as "VIEWING" | "EDITING") : "VIEWING";
      sendWordPresence(cid, wordId, state, true);
    }, 20000);
    return () => {
      clearInterval(heartbeat);
      sendWordPresence(cid, undefined, "IDLE");
      wordPresenceSentRef.current = null;
      setWordPresence({});
    };
  }, [page, session.sessionId, session.categoryId]);
  // 서버는 30초 안에 다시 알려 온 사람만 남긴다. 시간이 지난 표시도 여기서 지운다
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setPresence((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [uid, p] of Object.entries(prev)) {
          if (p.expiresAt && Date.parse(p.expiresAt) <= now) {
            delete next[Number(uid)];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setWordPresence((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [uid, p] of Object.entries(prev)) {
          if (p.expiresAt && Date.parse(p.expiresAt) <= now) {
            delete next[Number(uid)];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  /** 팀원이 고친 실행안 칸을 화면에 반영한다 (RESULT_UPDATED).
   * 편집 중인 칸은 덮어쓰지 않고, 편집이 끝난 뒤 서버에서 다시 불러온다. */
  const handleResultUpdated = (e: { data: Record<string, unknown> }) => {
    const byUserId = e.data.byUserId;
    if (byUserId === api.currentUser()?.id) return; // 내가 고친 것은 이미 반영돼 있다
    const resultId = Number(e.data.resultId);
    const shown = resultRef.current;
    if (!shown || shown.resultId !== resultId) return; // 지금 보는 실행안이 아니면 무시
    const items = (e.data.items ?? {}) as Record<string, ResultUpdateItem>;
    const keys = Object.keys(items);
    if (!keys.length) return;
    const byName = String(e.data.byName ?? "팀원");
    // 알림 문구의 칸 이름: items의 첫 키에 대응하는 양식 항목 이름
    const labelOf = (key: string) =>
      shown.sections[shown.keys?.indexOf(key) ?? -1]?.title ?? key;
    // 지금 편집 중이면 입력 중인 내용을 지우지 않는다. 안내만 띄우고 편집이 끝나면 새로 불러온다.
    if (editingRef.current) {
      staleRef.current = true;
      notify(`${byName}님이 '${labelOf(keys[0])}' 칸을 고쳤어요. 편집이 끝나면 최신 내용을 불러올게요.`);
      return;
    }
    setServerResult((prev) => (prev && prev.resultId === resultId ? applyResultUpdate(prev, items) : prev));
    notify(`${byName}님이 '${labelOf(keys[0])}' 칸을 고쳤어요.`);
  };
  // 실시간 알림: 팀원이 한 일을 새로고침 없이 반영한다 (내가 한 일은 이미 반영돼 있으니 건너뜀)
  // 세션 화면과 실행안 화면 모두 구독한다 (실행안 화면도 같은 세션 채널을 통해 RESULT_UPDATED를 받는다)
  useEffect(() => {
    if (preview) return;
    const sid =
      page === "session" ? session.sessionId : page === "result" ? serverResult?.resultSessionId : undefined;
    if (!sid) return;
    const sub = subscribeSession(sid, api.accessToken, (e) => {
      const me = api.currentUser()?.id;
      const mine = e.data.byUserId === me || e.data.userId === me || e.data.authorId === me;
      const name = String(e.data.name ?? e.data.authorName ?? "팀원");
      switch (e.type) {
        case "TREE_EXPANDED":
          if (!mine) setLiveKey((k) => k + 1);
          break;
        case "TREE_RESET":
          if (mine) break;
          setSession((prev) => {
            if (prev.categoryId !== e.data.categoryId) return prev;
            const pinned = (e.data.pinned as string[] | undefined) ?? [];
            const next = { ...prev, words: pinned, drawId: undefined, drawWords: undefined };
            writeLocal("session", next);
            return next;
          });
          setLiveKey((k) => k + 1);
          notify("팀원이 트리를 초기화했어요.");
          break;
        case "WORDS_PINNED":
          setSession((prev) => {
            if (prev.categoryId !== e.data.categoryId) return prev;
            const next = { ...prev, words: (e.data.pinned as string[] | undefined) ?? [] };
            writeLocal("session", next);
            return next;
          });
          if (!mine)
            notify(`${name}님이 '${String(e.data.word ?? "")}'를 ${e.data.action === "PIN" ? "고정" : "해제"}했어요.`);
          break;
        case "MEMBER_JOINED":
        case "MEMBER_LEFT":
          if (!mine) {
            notify(`${name}님이 ${e.type === "MEMBER_JOINED" ? "입장했어요" : "나갔어요"}.`);
            refreshSession(sid).catch(() => {});
          }
          break;
        case "MEMBER_ONLINE":
        case "MEMBER_OFFLINE": {
          const online = e.type === "MEMBER_ONLINE";
          const userId = Number(e.data.userId);
          setSession((prev) => {
            const next = withMemberOnline(prev, userId, online);
            if (next !== prev && !preview) writeLocal("session", next);
            return next;
          });
          if (!mine) notify(`${name}님이 ${online ? "접속했어요" : "접속을 끊었어요"}.`);
          break;
        }
        case "RESULT_CREATED":
          if (!mine) notify(`${name}님이 실행안 '${String(e.data.title ?? "")}'을 만들었어요. 히스토리에서 볼 수 있어요.`);
          break;
        case "RESULT_UPDATED":
          handleResultUpdated(e);
          break;
        case "PRESENCE": {
          const userId = Number(e.data.userId);
          if (userId === api.currentUser()?.id) break;
          const state = String(e.data.state ?? "VIEWING");
          // scope 로 결과물 커서와 단어 트리 커서를 나눠 보관한다
          if (e.data.scope === "WORD") {
            setWordPresence((prev) => {
              const next = { ...prev };
              if (state === "IDLE") delete next[userId];
              else
                next[userId] = {
                  userId,
                  name: String(e.data.name ?? "팀원"),
                  categoryId: Number(e.data.categoryId),
                  wordId: typeof e.data.wordId === "number" ? e.data.wordId : null,
                  word: typeof e.data.word === "string" ? e.data.word : null,
                  state,
                  expiresAt: String(e.data.expiresAt ?? ""),
                };
              return next;
            });
            break;
          }
          setPresence((prev) => {
            const next = { ...prev };
            if (state === "IDLE") delete next[userId];
            else
              next[userId] = {
                name: String(e.data.name ?? "팀원"),
                itemKey: e.data.itemKey ? String(e.data.itemKey) : undefined,
                state,
                cursor: typeof e.data.cursor === "number" ? e.data.cursor : undefined,
                expiresAt: e.data.expiresAt ? String(e.data.expiresAt) : undefined,
              };
            return next;
          });
          break;
        }
        case "SESSION_CLOSED":
          notify("방장이 세션을 종료했어요. 결과는 볼 수 있지만 새로 만들 수는 없어요.");
          break;
      }
    });
    subscriptionRef.current = sub;
    // 구독이 늦게 열렸을 때 보내지 못한 커서 상태를 지금 보낸다
    if (presenceSentRef.current) sub.sendPresence(presenceSentRef.current);
    const word = wordPresenceSentRef.current;
    if (word) sub.sendPresence({ categoryId: word.categoryId, wordId: word.wordId, state: word.state as "VIEWING" | "EDITING" | "IDLE" });
    return () => {
      if (subscriptionRef.current === sub) subscriptionRef.current = null;
      sub.close();
    };
  }, [page, session.sessionId, serverResult?.resultSessionId, user]);
  async function refreshSession(id: number, base: Session = session) {
    const info = await api.sessionInfo(id);
    const me = api.currentUser()?.id;
    // 응답을 기다리는 사이 사용자가 분야를 고르거나 단어를 고정했을 수 있으므로,
    // 같은 세션이면 그 순간의 최신 상태에 팀 정보만 합친다 (늦게 온 응답이 덮어쓰지 않게)
    setSession((prev) => {
      const next: Session = {
        ...(prev.sessionId === id ? prev : base),
        sessionId: id,
        code: info.teamCode ?? "",
        team: info.members.length > 1,
        members: info.members.map((m) => ({
          userId: m.userId,
          name: m.name,
          role: m.role,
          joinedAt: m.joinedAt,
          me: m.userId === me,
          online: m.online,
        })),
      };
      if (!preview) writeLocal("session", next);
      return next;
    });
  }
  async function newSession() {
    setOverlay(null);
    if (preview) {
      updateSession(initialSession());
      go("/session");
      return;
    }
    try {
      const s = await api.createSession("새 발상 세션");
      const base = { ...initialSession(), code: s.teamCode ?? "", sessionId: s.sessionId };
      updateSession(base);
      go("/session");
      await refreshSession(s.sessionId, base);
    } catch (e) {
      notify(errorText(e));
    }
  }
  async function join(e: FormEvent) {
    e.preventDefault();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setCodeError("영문과 숫자로 된 6자리 코드를 입력해 주세요.");
      return;
    }
    setCodeError("");
    if (!user) {
      setSaveMessage("팀 코드로 함께 작업하려면 먼저 로그인해 주세요.");
      setOverlay("save");
      return;
    }
    try {
      const j = await api.joinSession(code);
      const base = { ...initialSession(), sessionId: j.sessionId };
      updateSession(base);
      await refreshSession(j.sessionId, base);
      go("/session");
      notify(`'${j.name}' 세션에 입장했어요.`);
    } catch (err) {
      setCodeError(errorText(err));
    }
  }
  /** 카테고리 목록을 다시 읽는다 (만들기·수정·삭제 뒤) */
  async function reloadCategories() {
    const cs = await api.categories();
    setCatIds(Object.fromEntries(cs.map((c) => [c.name, c.id])));
    setCatList(cs);
    return cs;
  }
  function openCategoryCreate() {
    setEditingCategory(null);
    setOverlay("category");
  }
  function openCategoryEdit(c: api.CategoryDto) {
    setEditingCategory(c);
    setOverlay("category");
  }
  async function saveCategory(c: api.CategoryDetail, isEdit: boolean) {
    const oldName = editingCategory?.name;
    try {
      await reloadCategories();
      setOverlay(null);
      setEditingCategory(null);
      // 이름을 바꿨다면 지금 고른 분야도 새 이름으로 따라간다 (같은 분야라 고정 단어는 그대로 둔다)
      if (oldName && session.category === oldName) {
        updateSession({ ...session, category: c.name, categoryId: c.id });
      }
      notify(isEdit ? "카테고리를 고쳤어요." : "'" + c.name + "' 카테고리를 만들었어요.");
    } catch (e) {
      notify(errorText(e));
    }
  }
  async function removeCategory(c: api.CategoryDto) {
    try {
      await api.deleteCategory(c.id);
      const cs = await reloadCategories();
      setOverlay(null);
      setEditingCategory(null);
      // 지운 분야를 고르고 있었다면 남아 있는 첫 분야로 옮긴다 (id는 방금 읽은 목록에서 바로 쓴다)
      if (session.category === c.name) {
        const next = cs[0];
        if (next) {
          updateSession({
            ...session,
            category: next.name,
            categoryId: next.id,
            words: [],
            drawId: undefined,
            drawWords: undefined,
            expanded: false,
            reroll: 0,
          });
        } else updateSession({ ...session, category: null, categoryId: undefined });
      }
      notify("카테고리를 지웠어요.");
    } catch (e) {
      notify(errorText(e));
    }
  }
  function changeCategory(category: Category) {
    updateSession({
      ...session,
      category,
      // 목록을 아직 못 받았으면 번호 없이 고른다. TreeCanvas가 서버에서 찾아 채운다
      categoryId: catIds[category],
      words: [],
      drawId: undefined,
      drawWords: undefined,
      expanded: false,
      reroll: 0,
    });
  }
  const unfix = async (i: number) => {
    const word = session.words[i];
    if (!word) return;
    if (preview) {
      updateSession({ ...session, words: session.words.filter((_, n) => n !== i) });
      return;
    }
    if (!session.sessionId || !session.categoryId) return;
    try {
      const r = await api.unpinWord(session.sessionId, session.categoryId, word);
      updateSession({ ...session, words: r.pinned });
    } catch (e) {
      notify(errorText(e));
    }
  };
  /** 트리 초기화: 이 분야에서 뻗은 단어를 모두 지우고, 고정한 단어도 비운 뒤 처음처럼 다시 뻗는다 */
  async function resetTree() {
    setOverlay(null);
    if (!session.sessionId || !session.categoryId) return;
    try {
      const r = await api.resetTree(session.sessionId, session.categoryId, keepFixed);
      // reroll 값을 바꾸면 트리 캔버스가 다시 불러오고, 단어가 없는 하위 카테고리는 자동으로 다시 뻗는다
      updateSession({ ...session, words: r.pinned, drawId: undefined, drawWords: undefined, reroll: session.reroll + 1 });
      notify(
        r.pinned.length
          ? `고정한 단어 ${r.pinned.length}개를 남기고 나머지를 초기화했어요.`
          : "트리를 초기화했어요. 새 단어를 뻗고 있어요.",
      );
    } catch (e) {
      notify(errorText(e));
    }
  }
  async function generate() {
    if (session.words.length !== 3 || !session.category) return;
    // 키가 없으면 AI를 쓸 수 없으므로 먼저 키를 연결한다
    if (!preview && needKey) {
      setOverlay("aiKey");
      return;
    }
    if (preview || !session.sessionId || !session.categoryId) {
      setDraft(makePlan(session.category, session.words));
      setOverlay("loading");
      timer.current = setTimeout(() => setOverlay("idea"), 1400);
      return;
    }
    const words = session.words;
    setIdea({ title: "", summary: "", status: "GENERATING", words });
    setOverlay("loading");
    try {
      // 고정한 3개로 새 추출을 만들고(같은 조합이면 기존 추출 재사용) 아이디어를 생성한다.
      const same = session.drawId && session.drawWords && session.drawWords.join() === words.join();
      const drawId = same ? session.drawId! : (await api.draw(session.sessionId, session.categoryId, words)).drawId;
      if (!same) updateSession({ ...session, drawId, drawWords: words });
      const r = await api.generateIdea(drawId);
      noteAiMode(r.aiMode);
      setIdea({
        ideaId: r.ideaId,
        title: r.title ?? "",
        summary: r.summary ?? "",
        status: r.status,
        failure: r.failureReason,
        words: r.words,
        aiMode: r.aiMode,
      });
      if (r.status === "SUCCESS") updateSession({ ...session, drawId: undefined, drawWords: undefined });
    } catch (e) {
      const invalidKey = api.isInvalidAiKey(e);
      const keyRequired = api.isAiKeyRequired(e);
      if (invalidKey) {
        api.writeAiCheck({ state: "failed" });
        setAiKey((a) => ({ ...a, state: "failed" }));
      }
      setIdea({ title: "", summary: "", status: "FAILED", failure: errorText(e), words, invalidKey: invalidKey || keyRequired });
    }
    setOverlay("idea");
  }
  async function createResult() {
    // 키가 없으면 AI를 쓸 수 없으므로 먼저 키를 연결한다
    if (!preview && needKey) {
      setOverlay("aiKey");
      return;
    }
    if (preview || !idea?.ideaId) {
      const p = { ...draft, id: crypto.randomUUID() };
      updatePlans([p, ...plans]);
      setOverlay(null);
      go("/result/" + p.id);
      return;
    }
    setWorking(true);
    try {
      const r = await api.createResult(idea.ideaId);
      noteAiMode(r.aiMode);
      if (r.status !== "SUCCESS") {
        // 실패하면 빈 결과 화면으로 넘어가지 않고 아이디어 창에서 다시 시도하게 한다
        notify(r.failureReason || "실행안을 만들지 못했어요. 다시 시도해 주세요.");
        return;
      }
      const p = toPlan(r);
      setServerResult(p);
      go("/result/" + p.id);
      if (!p.saved) {
        setSaveMessage(p.loginPrompt || "히스토리로 남기고 싶다면 로그인해 주세요. 나가면 저장되지 않습니다.");
        setTimeout(() => setOverlay("save"), 0);
      } else notify("실행안을 만들어 히스토리에 저장했어요.");
    } catch (e) {
      aiError(e, "AI가 실행안을 만들지 못했어요.");
    } finally {
      setWorking(false);
    }
  }
  async function copy(text: string, message = "복사했어요.") {
    try {
      await navigator.clipboard.writeText(text);
      notify(message);
    } catch {
      notify("복사 권한을 사용할 수 없어요. 내보내기로 파일을 저장해 주세요.");
    }
  }
  const planText = (p: Plan, md = false) =>
    `${md ? "# " : ""}${p.title}\n\n${p.summary}\n\n사용한 단어: ${p.words.join(" · ")}\n\n${p.sections.map((s) => `${md ? "## " : ""}${s.title}\n${s.body}`).join("\n\n")}${p.refined ? "\n\n보완 내용\n" + p.refined : ""}`;
  async function exportPlan(format: string) {
    if (!result) return;
    if (result.resultId && !preview) {
      try {
        await api.exportResult(result.resultId, format.toLowerCase() as "pdf" | "txt" | "md", result.title);
        notify(format + " 파일로 내보냈어요.");
      } catch (e) {
        notify(errorText(e));
      }
      return;
    }
    if (format === "PDF") {
      window.print();
      return;
    }
    const blob = new Blob(["\uFEFF" + planText(result, format === "MD")], {
      type:
        format === "MD"
          ? "text/markdown;charset=utf-8"
          : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.title + "." + format.toLowerCase();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(format + " 파일로 내보냈어요.");
  }
  /** 편집 중에 팀원이 고친 칸이 있으면 편집이 끝난 뒤 서버에서 최신 내용을 다시 불러온다 */
  function reloadIfStale(resultId: number) {
    if (!staleRef.current) return;
    staleRef.current = false;
    api.getResult(resultId).then((r) => setServerResult(toPlan(r))).catch(() => {});
  }
  /** 팀원이 먼저 고친 항목이 있으면 서버가 409로 거절한다. 충돌한 칸을 최신 내용으로 바꾸고 다시 저장할 수 있게 한다 */
  function handleConflict(e: unknown, resultId: number, changed: Record<string, string>) {
    const data = api.staleVersionData(e);
    const current = data?.current ? toPlan(data.current) : null;
    if (current) setServerResult(current);
    else api.getResult(resultId).then((r) => setServerResult(toPlan(r))).catch(() => {});
    // 서버가 알려 준 충돌 항목만 최신 내용으로 바꿔 준다. 나머지 칸은 내 입력을 그대로 둔다.
    const stale = new Set(data?.staleItems ?? Object.keys(changed));
    setEdit((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => {
        const key = result?.keys?.[i];
        if (!key || !stale.has(key)) return s;
        const latest = current?.sections[i]?.body;
        return latest === undefined ? s : { ...s, body: latest };
      }),
    }));
    setMode("edit");
    notify("팀원이 먼저 고쳤어요. 최신 내용으로 바꿨으니 다시 저장해 주세요.");
  }
  function saveEdit() {
    if (!edit.title.trim()) {
      notify("제목을 입력해 주세요.");
      return;
    }
    const next = { ...edit, title: edit.title.trim() };
    if (!preview && result?.resultId && result.keys) {
      // 서버에는 고친 칸만 보낸다 (안 보내면 팀원에게 바뀌지 않은 칸까지 알림이 간다)
      const items = Object.fromEntries(
        result.keys
          .map((k, i) => [k, edit.sections[i].body] as const)
          .filter(([, body], i) => body !== result.sections[i].body),
      );
      if (!Object.keys(items).length) {
        setMode("view");
        reloadIfStale(result.resultId);
        notify("바뀐 내용이 없어요.");
        return;
      }
      // 마지막으로 본 항목별 수정 횟수를 함께 보내면, 그 사이 팀원이 고친 칸은 덮어쓰지 않는다
      const baseVersions = Object.fromEntries(
        Object.keys(items).map((k) => [k, result.versions?.[k] ?? 0]),
      );
      api
        .updateResult(result.resultId, items, baseVersions)
        .then((r) => {
          setServerResult(toPlan(r));
          setMode("view");
          reloadIfStale(r.resultId);
          notify("변경 사항을 저장했어요.");
        })
        .catch((e) => {
          if (api.isStaleVersion(e)) handleConflict(e, result.resultId!, items);
          else notify(errorText(e));
        });
      return;
    }
    if (preview) setDraft(next);
    else updatePlans(plans.map((p) => (p.id === next.id ? next : p)));
    setMode("view");
    notify("변경 사항을 저장했어요.");
  }
  function refine() {
    if (!result) return;
    // 키가 없으면 AI를 쓸 수 없으므로 먼저 키를 연결한다
    if (!preview && needKey) {
      setOverlay("aiKey");
      return;
    }
    setRefining(true);
    if (!preview && result.resultId) {
      api
        .regenerate(result.resultId, request.trim())
        .then((r) => {
          noteAiMode(r.aiMode);
          setServerResult(toPlan(r));
          setMode("view");
          setRequest("");
          notify(r.notice || "AI가 실행안을 보완했어요.");
        })
        .catch((e) => aiError(e, "AI가 실행안을 보완하지 못했어요."))
        .finally(() => setRefining(false));
      return;
    }
    timer.current = setTimeout(() => {
      const text = request.trim()
        ? `요청: ${request.trim()}\n1주차 목표와 준비 항목 정리 → 2주차 시제품 테스트 → 3주차 피드백 수집과 개선`
        : "1주차 재료 비율 테스트 → 2주차 굽는 시간 조정 → 3주차 시식 피드백 반영";
      const next = { ...result, refined: text };
      if (preview) setDraft(next);
      else updatePlans(plans.map((p) => (p.id === result.id ? next : p)));
      setMode("view");
      setRefining(false);
      notify("실행안을 보완했어요. 바뀐 부분은 초록색으로 표시돼요. (예시)");
    }, 1200);
  }
  const viewHistory = () => {
    if (!user) {
      setReturnAfterLogin(true);
      setOverlay("login");
    } else setOverlay("history");
  };
  useEffect(() => {
    if (preview || overlay !== "history") return;
    setHistoryItems(null);
    const t = setTimeout(() => {
      api
        .history(search.trim(), filter === "전체" ? null : catIds[filter] ?? null)
        .then((h) => setHistoryItems(h.items))
        .catch((e) => {
          setHistoryItems([]);
          notify(errorText(e));
        });
    }, 250);
    return () => clearTimeout(t);
  }, [overlay, search, filter]);
  const [sideHistory, setSideHistory] = useState<api.HistoryItem[] | null>(null);
  useEffect(() => {
    if (preview || page !== "session" || !user) return;
    api
      .history("", null)
      .then((h) => setSideHistory(h.items))
      .catch(() => setSideHistory([]));
  }, [page, user, overlay === "history"]);
  const historyResults = plans.filter(
    (p) =>
      (filter === "전체" || p.category === filter) &&
      [p.title, ...p.words]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const closeOverlay = () => {
    if (timer.current && overlay === "loading") clearTimeout(timer.current);
    setOverlay(null);
  };
  const shownUser = preview === "21" ? "이팀원" : user;
  const memberCount = session.members?.length ?? (session.team ? 2 : 1);
  const onlineCount = onlineMemberCount(session);
  const myUserId = api.currentUser()?.id;
  /** 참여자 한 명의 테두리 색. userId 순으로 색을 배정해 모든 기기에서 같은 사람이 같은 색이 된다 */
  const memberColor = (userId?: number) => {
    const sorted = [...(session.members ?? [])].sort((a, b) => (a.userId ?? 0) - (b.userId ?? 0));
    const i = sorted.findIndex((m) => m.userId === userId);
    return i < 0 ? "#9a9a9a" : MEMBER_COLORS[i % MEMBER_COLORS.length];
  };
  /** 히스토리 카드의 참여자 표시. 팀 세션이 아니면 숨긴다 */
  function historyMembers(h: api.HistoryItem) {
    if (!h.teamSession || !h.members?.length) return null;
    const names = h.members.map((m) => {
      const tags = [m.role === "OWNER" ? "방장" : "", m.userId === myUserId ? "나" : ""].filter(Boolean);
      return `${m.name}${tags.length ? `(${tags.join(", ")})` : ""}`;
    });
    // 3명 넘으면 첫 이름만 남기고 전체는 title(툴팁)로 보여 준다
    const shown = names.length > 2 ? `${names[0]} 외 ${names.length - 1}명` : names.join(" · ");
    return { shown, title: names.join(" · ") };
  }
  /** AI 키 상태 버튼 (헤더·작업 화면 상단에서 함께 씀) */
  const aiKeyButton = (cls = "") => (
    <Button
      variant="ghost"
      className={`ai-key-button ${cls}`}
      onClick={() => setOverlay("aiKey")}
      aria-label={`Gemini API 키 설정, 현재 ${aiKeyLabel(aiKey)}`}
    >
      <span className={`ai-key-status ${aiKeyDot(aiKey)}`} aria-hidden="true" />
      <span className="desktop-only">{aiKeyLabel(aiKey)}</span>
      <span className="mobile-only">AI 키</span>
    </Button>
  );
  const categoryHints: Record<string, string> = {
    "음식 개발": "신메뉴, 레시피 아이디어",
    "프로그램 개발": "서비스, 앱 기획 아이디어",
    "공모전 기획": "주제, 기획안 아이디어",
  };
  return (
    <div className={`app page-${page}`}>
      <header className="header">
        <a href="#/" className="brand" aria-label="TreePlan 처음 화면">
          <Logo />
          <span className="tagline">단어 세 개에서 시작하는 AI 발상 도구</span>
        </a>
        {page === "session" && (
          <div className="header-session desktop-only">
            <span>생성 일자 {dateLabel(session.created)}</span>
            <button
              className="team-code"
              onClick={() => {
                if (session.code) copy(session.code, "팀 코드를 복사했어요.");
                else {
                  setSaveMessage("팀 코드로 함께 작업하려면 로그인해 주세요. 로그인하면 지금 세션의 팀 코드가 생겨요.");
                  setOverlay("save");
                }
              }}
            >
              <span className="muted">팀 코드</span>
              <span className="mono">{session.code || "로그인 필요"}</span>
              <Icon name="copy" />
            </button>
            {aiKeyButton("desktop-only")}
          </div>
        )}
        <nav className="header-actions" aria-label="주 메뉴">
          {user && (
            <>
              <span className="desktop-only user-name">{shownUser}</span>
              <Button
                variant="ghost"
                className="desktop-only"
                onClick={() => {
                  api.logout();
                  setUser(null);
                  updateSession(initialSession());
                  go("/");
                  notify("로그아웃했어요.");
                }}
              >
                로그아웃
              </Button>
            </>
          )}
          {!preview && aiKeyButton()}
          <Button
            variant={user ? "secondary" : "ghost"}
            className={`history-button ${page === "home" ? "home-history" : ""}`}
            onClick={viewHistory}
            aria-label="히스토리"
          >
            <Icon name="history" />
            <span>히스토리</span>
          </Button>
          {!user &&
            (page === "home" || !["session", "result"].includes(page)) && (
              <Button onClick={() => setOverlay("login")}>로그인</Button>
            )}
          {["session", "result"].includes(page) && (
            <button
              className="icon-button mobile-only more"
              aria-label="더 보기 메뉴"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              ⋯
            </button>
          )}
        </nav>
        {menu && (
          <div className="more-menu">
            <strong>{shownUser || "게스트"}</strong>
            <p>{user ? "로그인됨" : "로그인 없이 사용 중"}</p>
            <button
              onClick={() => {
                if (user) {
                  api.logout();
                  setUser(null);
                  updateSession(initialSession());
                  go("/");
                } else setOverlay("login");
                setMenu(false);
              }}
            >
              {user ? "로그아웃" : "로그인"}
            </button>
            <a href="#/screens">전체 화면 보기</a>
            <a href="#/">처음 화면</a>
          </div>
        )}
      </header>
      {page === "home" && (
        <main className="home">
          <section className="intro">
            <h1>
              막힌 생각에,
              <br />
              낯선 단어 세 개를
              <br />
              더해보세요.
            </h1>
            <p>
              음식 개발 · 프로그램 개발 · 공모전 기획 중 하나를 고르면,
              <br className="desktop-only" /> 트리에서 마음에 드는 단어 3개를 직접 골라
              AI가 아이디어와 실행안으로 연결해 드려요.
            </p>
          </section>
          <section className="start-panel" aria-label="시작하기">
            <div className="start-description">
              <h2>혼자 시작하기</h2>
              <p>
                {user
                  ? "새 세션을 만들고 팀원을 초대할 수 있어요."
                  : "로그인 없이 바로 시작할 수 있어요."}
              </p>
            </div>
            <Button
              variant="primary"
              className="large full"
              onClick={newSession}
            >
              새로 시작하기
            </Button>
            <hr className="desktop-only" />
            <div className="start-description">
              <h2>팀 코드로 함께 시작하기</h2>
              <p>팀원에게 받은 6자리 코드를 입력하세요.</p>
            </div>
            <form className="code-form" onSubmit={join}>
              <label className="sr-only" htmlFor="team-code">
                팀 코드 6자리
              </label>
              <input
                id="team-code"
                className="mono"
                value={code}
                placeholder={
                  matchMedia("(max-width:767px)").matches
                    ? "팀 코드 6자리"
                    : "예: K7M2QX"
                }
                maxLength={6}
                onChange={(e) => {
                  setCode(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  );
                  setCodeError("");
                }}
                aria-invalid={!!codeError}
                aria-describedby={codeError ? "code-error" : undefined}
              />
              <Button type="submit">입장하기</Button>
            </form>
            {codeError && (
              <p role="alert" id="code-error" className="field-error">
                {codeError}
              </p>
            )}
            <p className="start-footer">
              {user ? (
                `${user}님의 아이디어는 히스토리에 자동으로 저장돼요.`
              ) : (
                <>
                  히스토리를 남기려면{" "}
                  <button
                    className="text-link"
                    onClick={() => setOverlay("login")}
                  >
                    로그인
                  </button>
                </>
              )}
            </p>
          </section>
          <section className="journey" aria-label="이용 순서">
            {[
              ["분야 고르기", "음식 · 프로그램 · 공모전 중 하나"],
              ["단어 3개 고정", "가지를 뻗고 마음에 드는 단어를 고정"],
              ["생성", "아이디어 → 분야별 실행안"],
            ].map(([title, sub], i) => (
              <div key={title} className="journey-step">
                <span className="number">0{i + 1}</span>
                <div className="journey-tick">
                  <img src={asset("af4a6.svg")} alt="" />
                </div>
                <div>
                  <strong>{title}</strong>
                  <p>{sub}</p>
                </div>
              </div>
            ))}
            <img className="journey-end" src={asset("50f38.svg")} alt="" />
          </section>
        </main>
      )}
      {page === "session" && (
        <main className="session">
          <aside className="session-side desktop-only" aria-label="분야 선택">
            <button
              className="side-profile"
              aria-expanded={overlay === "members"}
              onClick={() => setOverlay("members")}
            >
              <span className="side-avatar" aria-hidden="true" />
              <strong>
                {(() => {
                  const me = session.members?.find((m) => m.name === shownUser);
                  if (me) return `${me.name}${me.role === "OWNER" ? " (방장)" : ""}`;
                  return `${shownUser || "게스트"}${preview === "21" ? "" : " (방장)"}`;
                })()}
              </strong>
              <span className="muted caption">참여자 {memberCount}명 · 온라인 {onlineCount}</span>
              <Icon name="down" />
            </button>
            <h2 className="side-title">어떤 아이디어를 만들까요?</h2>
            <p className="side-help">
              단어를 누르면 가지가 뻗어요.
              <br />
              마음에 드는 단어 3개에 &apos;고정&apos;을 눌러 주세요.
            </p>
            <div className="category-cards">
              {categoryNames.map((c) => {
                const found = catList.find((x) => x.name === c);
                return (
                <div
                  key={c}
                  className={`category-card ${session.category === c ? "selected" : ""}`}
                >
                  <button
                    className="category-card-main"
                    aria-pressed={session.category === c}
                    onClick={() => changeCategory(c)}
                  >
                    <span className="category-art" aria-hidden="true">
                      {session.category === c && (
                        <img src={asset("check-white.svg")} alt="" />
                      )}
                    </span>
                    <span className="category-text">
                      <strong>{c}</strong>
                      <small>{categoryHints[c] ?? "나만의 아이디어 분야"}</small>
                    </span>
                  </button>
                  {found?.custom && (
                    <button
                      className="category-edit"
                      aria-label={`${c} 카테고리 수정`}
                      onClick={() => openCategoryEdit(found)}
                    >
                      수정
                    </button>
                  )}
                </div>
                );
              })}
              {user && !preview && (
                <button className="category-add" onClick={openCategoryCreate}>
                  <span className="category-add-icon" aria-hidden="true">
                    <Icon name="plus" />
                  </span>
                  <span className="category-text">
                    <strong>카테고리 만들기</strong>
                    <small>나만의 분야와 하위 3개를 정해요</small>
                  </span>
                </button>
              )}
            </div>
            <div className="side-history-head">
              <span>히스토리</span>
              <button onClick={viewHistory}>전체 보기</button>
            </div>
            <ul className="side-history">
              {(preview ? plans.map((p) => p.category) : (sideHistory ?? []).map((h) => h.categoryName))
                .slice(0, 6)
                .map((name, i) => (
                  <li key={i}>
                    <span>{name}</span>
                    <button className="side-more" aria-label="히스토리 열기" onClick={viewHistory}>
                      <span aria-hidden="true">···</span>
                    </button>
                  </li>
                ))}
            </ul>
          </aside>
          <div className="session-bar">
            <h1>
              <span className="desktop-only">
                생성 일자 {dateLabel(session.created)}
              </span>
              <span className="mobile-only">
                생성 일자 {dateLabel(session.created, true)}
              </span>
            </h1>
            <div className="session-meta">
              <button
                className="team-code"
                onClick={() => {
                  if (session.code) copy(session.code, "팀 코드를 복사했어요.");
                  else {
                    setSaveMessage("팀 코드로 함께 작업하려면 로그인해 주세요. 로그인하면 지금 세션의 팀 코드가 생겨요.");
                    setOverlay("save");
                  }
                }}
              >
                <span className="desktop-only muted">팀 코드</span>
                <span className="mono">{session.code || "로그인 필요"}</span>
                <Icon name="copy" />
              </button>
              <button
                className="members-button"
                aria-expanded={overlay === "members"}
                onClick={() => setOverlay("members")}
              >
                <Icon name="users" />
                <span className="desktop-only">
                  {session.members
                    ? session.members.map((m) => `${m.name}${m.role === "OWNER" ? " (방장)" : ""}`).join(" · ")
                    : `${shownUser || "게스트"} (방장)${session.team ? " · 이팀원" : ""}`}
                </span>
                <span className="mobile-only">{memberCount}</span>
                <Icon name="down" />
              </button>
            </div>
          </div>
          <div className="category-band">
            <Numbered n="01">어떤 아이디어를 만들까요?</Numbered>
            <div className="category-options">
              {categoryNames.map((c) => (
                <Button
                  key={c}
                  variant={session.category === c ? "dark" : "secondary"}
                  aria-pressed={session.category === c}
                  onClick={() => changeCategory(c)}
                >
                  {c}
                </Button>
              ))}
              {user && !preview && (
                <Button variant="secondary" onClick={openCategoryCreate}>
                  <Icon name="plus" />
                  카테고리 만들기
                </Button>
              )}
            </div>
            <p className="category-help">
              {session.category
                ? "단어를 누르면 가지가 뻗어요. 마음에 드는 단어 3개에 '고정'을 눌러 주세요."
                : "분야를 고르면 아래 캔버스에 단어 트리가 펼쳐져요."}
            </p>
          </div>
          {preview ? (
            <TreeCanvasPreview
              previewLoading={preview === "08"}
              session={session}
              update={updateSession}
              notify={notify}
            />
          ) : (
            <TreeCanvas
              session={session}
              update={updateSession}
              notify={notify}
              liveKey={liveKey}
              openAiKey={() => setOverlay("aiKey")}
              onAiMode={noteAiMode}
              watchers={Object.values(wordPresence)
                .filter((p) => p.categoryId === session.categoryId && p.state !== "IDLE")
                .map((p) => ({ ...p, color: memberColor(p.userId) }))}
              onWordPresence={(wordId, state) =>
                session.categoryId && sendWordPresence(session.categoryId, wordId, state)
              }
            />
          )}
          <section className="combo-dock" aria-label="이번 조합">
            <div className="sheet-handle" />
            <div className="combo-head">
              <Numbered n="03">이번 조합</Numbered>
              <span className="combo-count">
                <span className="mono muted">{session.words.length} / 3</span>
                <span className="combo-count-label">고정</span>
              </span>
            </div>
            <div className="combo-slots">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`combo-slot ${session.words[i] ? "filled" : ""}`}
                  // 고정된 칸을 한 번 더 누르면 고정 해제
                  role={session.words[i] ? "button" : undefined}
                  tabIndex={session.words[i] ? 0 : undefined}
                  aria-label={session.words[i] ? `${session.words[i]} 고정 해제` : undefined}
                  style={session.words[i] ? { cursor: "pointer" } : undefined}
                  onClick={() => session.words[i] && unfix(i)}
                  onKeyDown={(e) => {
                    if (session.words[i] && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      unfix(i);
                    }
                  }}
                >
                  <div>
                    <span className="slot-number">{i + 1}</span>
                    {session.words[i] && <span className="slot-meta desktop-only">고정한 단어</span>}
                    <span className="slot-text">{session.words[i] || "비어 있음"}</span>
                    {session.words[i] && (
                      <button
                        aria-label={`${session.words[i]} 고정 해제`}
                        onClick={(e) => {
                          e.stopPropagation();
                          unfix(i);
                        }}
                      >
                        <Icon name="close" />
                      </button>
                    )}
                  </div>
                  <p>
                    {session.words[i]
                      ? "고정됨 · 눌러서 해제"
                      : "트리에서 단어를 고정하세요"}
                  </p>
                </div>
              ))}
            </div>
            <div className="combo-actions">
              <div>
                <Button
                  className="large"
                  disabled={!session.category}
                  onClick={() => {
                    if (!preview) {
                      setOverlay("treeReset");
                      return;
                    }
                    updateSession({
                      ...session,
                      words: [],
                      expanded: false,
                      reroll: session.reroll + 1,
                    });
                    notify("새로운 단어를 뽑았어요.");
                  }}
                >
                  <Icon name="shuffle" />
                  {preview ? "다시 뽑기" : "트리 초기화"}
                </Button>
                <Button
                  variant="primary"
                  className="large generate"
                  disabled={session.words.length !== 3}
                  onClick={generate}
                >
                  생성
                </Button>
              </div>
              <p>
                {session.words.length === 3
                  ? "이 조합으로 아이디어를 만들어 보세요"
                  : "단어 3개를 고정하면 생성할 수 있어요"}
              </p>
            </div>
          </section>
        </main>
      )}
      {page === "result" && result && (
        <main className={`result-page ${mode === "edit" ? "editing" : ""}`}>
          <article className="result-document">
            <div className="result-intro">
              <p className="eyebrow">{result.category} · AI 아이디어 초안</p>
              {mode === "edit" ? (
                <input
                  className="edit-title"
                  aria-label="결과물 제목"
                  value={edit.title}
                  onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                />
              ) : (
                <h1>
                  {result.title.includes("에 어울리는 ") ? (
                    <>
                      {result.title.split("에 어울리는 ")[0]}에 어울리는
                      <span className="result-title-break" />{" "}
                      {result.title.split("에 어울리는 ")[1]}
                    </>
                  ) : (
                    result.title
                  )}
                </h1>
              )}
              {mode === "edit" ? (
                <textarea
                  aria-label="결과물 소개"
                  value={edit.summary}
                  onChange={(e) =>
                    setEdit({ ...edit, summary: e.target.value })
                  }
                />
              ) : (
                <p className="result-summary">
                  <span className="desktop-only">{result.summary}</span>
                  <span className="mobile-only">
                    {result.summary.split(" 세 단어가")[0]}
                  </span>
                </p>
              )}
              <div className="word-chips">
                <span className="desktop-only muted">사용한 단어</span>
                {result.words.map((w) => (
                  <span className="chip" key={w}>
                    {w}
                  </span>
                ))}
              </div>
              {mode === "view" && !!result.wordReasons?.length && (
                <div className="word-reasons">
                  <strong>단어별 연결 이유</strong>
                  <ul>
                    {result.wordReasons.map((r) => (
                      <li key={r.word}>
                        <span className="chip">{r.word}</span>
                        <span>{r.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="ai-note">
                {result.aiMode === "mock" && !preview ? (
                  <>
                    AI 키가 연결되어 있지 않아요.{" "}
                    <button className="text-link" onClick={() => setOverlay("aiKey")}>
                      AI 키 설정
                    </button>
                  </>
                ) : (
                  "AI가 만든 초안이에요. 사실 여부와 실현 가능성은 직접 확인해 주세요."
                )}
              </p>
            </div>
            <hr className="strong-line" />
            <div className="result-sections">
              {result.sections.map((s, i) => {
                const key = result.keys?.[i];
                // 이 칸을 보고 있거나 고치는 팀원
                const watchers = Object.entries(presence).filter(
                  ([, p]) => p.itemKey === key && p.state !== "IDLE",
                );
                // 읽기 모드에서 보여 줄 팀원 커서 (서버가 보내 준 글자 위치 그대로)
                const editorCursor = watchers.find(([, p]) => p.state === "EDITING" && typeof p.cursor === "number");
                return (
                <section
                  className={`result-section ${i === 4 ? "reason" : ""} ${i === 2 && result.refined ? "refined" : ""}`}
                  key={s.title}
                >
                  <Numbered n={`0${i + 1}`}>
                    {s.title}
                    {i === 2 && result.refined && (
                      <span className="refined-tag">보완됨</span>
                    )}
                  </Numbered>
                  {watchers.length > 0 && (
                    <p className="presence-editing">
                      {watchers
                        .map(([, p]) => `${p.name}님이 ${p.state === "EDITING" ? "고치는 중" : "보는 중"}`)
                        .join(" · ")}
                    </p>
                  )}
                  {mode === "edit" ? (
                    <textarea
                      aria-label={s.title}
                      value={edit.sections[i].body}
                      rows={Math.max(
                        3,
                        edit.sections[i].body.split("\n").length + 1,
                      )}
                      onFocus={() => key && sendPresence({ resultId: result.resultId!, itemKey: key, state: "EDITING" })}
                      onBlur={() => key && sendPresence({ resultId: result.resultId!, itemKey: key, state: "IDLE" })}
                      onSelect={(e) => {
                        if (!key) return;
                        const cursor = (e.target as HTMLTextAreaElement).selectionStart;
                        sendPresence({ resultId: result.resultId!, itemKey: key, state: "EDITING", cursor });
                      }}
                      onChange={(e) => {
                        const body = e.target.value;
                        setEdit({
                          ...edit,
                          sections: edit.sections.map((s, n) =>
                            n === i ? { ...s, body } : s,
                          ),
                        });
                        if (key) {
                          const cursor = e.target.selectionStart;
                          sendPresence({ resultId: result.resultId!, itemKey: key, state: "EDITING", cursor });
                        }
                      }}
                    />
                  ) : (
                    <div className="section-body">
                      {editorCursor
                        ? renderWithCursor(s.body, editorCursor[1].cursor!, editorCursor[1].name)
                        : s.body.split("\n").map((line, n) => (
                            <p key={n}>{line}</p>
                          ))}
                      {i === 2 && result.refined && (
                        <p className="refinement">{result.refined}</p>
                      )}
                    </div>
                  )}
                </section>
                );
              })}
              {mode === "view" && !!result.improvementQuestions?.length && (
                <section className="result-section questions">
                  <Numbered n={String(result.sections.length + 1).padStart(2, "0")}>더 생각해 볼 질문</Numbered>
                  <div className="section-body">
                    <ul className="question-list">
                      {result.improvementQuestions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}
            </div>
            <div className="document-actions">
              {mode === "view" ? (
                <>
                  <div className="result-primary-actions">
                    <Button
                      onClick={() => {
                        updateSession({
                          ...session,
                          category: result.category,
                          // 결과물이 속한 분야 번호를 그대로 쓴다 (목록에 없어도 정확함)
                          categoryId: result.categoryId ?? catIds[result.category],
                          words: [],
                          drawId: undefined,
                          drawWords: undefined,
                        });
                        go("/session");
                      }}
                    >
                      <Icon name="shuffle" />
                      <span className="desktop-only">
                        새 단어로 다시 만들기
                      </span>
                      <span className="mobile-only">다시 만들기</span>
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setEdit(structuredClone(result));
                        setMode("edit");
                      }}
                    >
                      <Icon name="edit" />
                      직접 수정
                    </Button>
                    <Button
                      variant="ghost"
                      className="refine-button"
                      onClick={() => setMode("refine")}
                    >
                      세부안 보완
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => copy(planText(result))}
                    >
                      <Icon name="copy" />
                      복사
                    </Button>
                  </div>
                  <div className="export-actions">
                    <span className="muted">내보내기</span>
                    {["PDF", "MD", "TXT"].map((f) => (
                      <button
                        key={f}
                        onClick={() => exportPlan(f)}
                        title={
                          f === "PDF"
                            ? "인쇄 창에서 PDF로 저장"
                            : `${f} 파일 다운로드`
                        }
                      >
                        {f}
                      </button>
                    ))}
                    {(preview || result.canDelete !== false) && (
                    <button
                      className="delete-button"
                      onClick={() => setOverlay("delete")}
                    >
                      <Icon name="delete" />
                      삭제
                    </button>
                    )}
                  </div>
                </>
              ) : mode === "edit" ? (
                <div className="edit-actions">
                  <p>직접 수정 중이에요. 저장해야 변경 사항이 반영돼요.</p>
                  <Button
                    onClick={() => {
                      setMode("view");
                      if (result?.resultId) reloadIfStale(result.resultId);
                    }}
                  >
                    취소
                  </Button>
                  <Button variant="primary" onClick={saveEdit}>
                    저장
                  </Button>
                </div>
              ) : (
                <div className="refine-form">
                  <label htmlFor="refine">어떤 부분을 보완할까요? (선택)</label>
                  <textarea
                    id="refine"
                    value={request}
                    onChange={(e) => setRequest(e.target.value)}
                    placeholder="실행 일정을 주 단위로 더 자세히 나눠 주세요"
                  />
                  <p>비워 두면 전체 실행안을 더 구체적으로 다듬어요.</p>
                  <div>
                    <Button onClick={() => setMode("view")} disabled={refining}>
                      취소
                    </Button>
                    <Button
                      variant="primary"
                      onClick={refine}
                      disabled={refining}
                    >
                      {refining ? "보완 중…" : "보완 요청"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </article>
          <p className="result-meta">
            {result.author || shownUser || "게스트"} ·{" "}
            {new Date(result.created).toLocaleString("ko-KR")} ·{" "}
            {preview
              ? "이 브라우저에 저장된 예시"
              : result.saved
                ? "히스토리에 저장됨"
                : "저장되지 않음 · 로그인하면 히스토리에 남아요"}
          </p>
        </main>
      )}
      {page === "result" && !result && resultLoading && (
        <main className="error-page">
          <h1>결과물을 불러오고 있어요</h1>
        </main>
      )}
      {(page === "404" || page === "401" || (page === "result" && !result && !resultLoading)) && (
        <main className="error-page">
          <p className="error-code mono">{page === "401" ? "401" : "404"}</p>
          <h1>{page === "401" ? "로그인이 필요해요" : "없는 화면이에요"}</h1>
          <p>
            {page === "401" ? (
              <>
                세션과 결과물은 참여자만 볼 수 있어요.
                <br />
                로그인하면 이 화면으로 바로 돌아와요.
              </>
            ) : (
              "주소가 바뀌었거나 삭제된 화면이에요."
            )}
          </p>
          <div>
            {page === "401" && (
              <Button
                variant="dark"
                onClick={() => {
                  setReturnAfterLogin(true);
                  setOverlay("login");
                }}
              >
                로그인
              </Button>
            )}
            <Button
              variant={page === "401" ? "secondary" : "dark"}
              onClick={() => go("/")}
            >
              처음 화면으로
            </Button>
          </div>
        </main>
      )}
      {page === "screens" && (
        <main className="screen-directory">
          <h1>TreePlan 화면 목록</h1>
          <p>
            같은 화면이 768px 미만에서 Figma의 M 화면 구성으로 전환됩니다. 아래
            미리보기 상태는 저장된 세션을 변경하지 않습니다.
          </p>
          <div className="demo-note">
            프론트엔드 데모 · 로그인, AI 생성, 팀 참여는 로컬 예시이며 서버에
            연결되지 않습니다.
          </div>
          <div className="screen-grid">
            {screenList.map(([id, title]) => (
              <a key={id} href={"#/preview/" + id}>
                <span className="mono">{id}</span>
                <strong>{title}</strong>
                <span>PC / M-{id} ↗</span>
              </a>
            ))}
          </div>
          <a className="text-link" href="#/responsive">
            반응형 규칙 · Breakpoints
          </a>
        </main>
      )}
      {page === "responsive" && <ResponsiveGuide />}
      {["login", "signup", "reset"].includes(overlay || "") && (
        <AuthModal
          type={overlay as "login" | "signup" | "reset"}
          onClose={closeOverlay}
          onType={setOverlay}
          onSuccess={(name) => {
            setUser(name);
            if (preview) writeLocal("user", name);
            if (returnAfterLogin) {
              if (page === "401") go("/session");
              setOverlay("history");
              setReturnAfterLogin(false);
            } else setOverlay(null);
            if (!preview && session.sessionId) refreshSession(session.sessionId).catch(() => {});
            notify(`${name}님, 로그인했어요. 지금까지 만든 결과도 히스토리에 저장됐어요.`);
          }}
          notify={notify}
        />
      )}
      {(overlay === "loading" || overlay === "idea") && (
        <Modal label="아이디어" onClose={closeOverlay} className="idea-modal">
          <Close onClick={closeOverlay} />
          <p className="eyebrow">
            {session.category || draft.category} · AI 아이디어 초안
          </p>
          <div className="word-chips">
            <span className="desktop-only muted">이번 조합</span>
            {(idea && !preview ? idea.words : draft.words).map((w) => (
              <span className="chip" key={w}>
                {w}
              </span>
            ))}
          </div>
          {overlay === "loading" ? (
            <div className="idea-loading">
              <img className="spinner" src={asset("b5da8.svg")} alt="" />
              <h2>아이디어를 만들고 있어요</h2>
              <p>세 단어의 연결점을 찾는 중이에요.</p>
              <p className="muted">
                {preview ? "예시 아이디어를 준비하고 있어요." : "AI 응답에 길게는 1분 가까이 걸릴 수 있어요."}
              </p>
            </div>
          ) : idea && !preview ? (
            idea.status === "SUCCESS" ? (
              <>
                <h1>{idea.title}</h1>
                <p className="idea-description">{idea.summary}</p>
                <p className="muted caption">
                  AI가 만든 초안이에요. 사실 여부와 실현 가능성은 직접 확인해 주세요.
                </p>
                <div className="idea-actions">
                  <Button onClick={generate} disabled={working}>
                    다시 생성
                  </Button>
                  <Button variant="primary" onClick={createResult} disabled={working}>
                    {working ? "실행안 만드는 중…" : "이 아이디어로 실행안 만들기"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h1>아이디어를 만들지 못했어요</h1>
                <p className="idea-description">{idea.failure || "잠시 후 다시 시도해 주세요."}</p>
                <div className="idea-actions">
                  {idea.invalidKey && (
                    <Button onClick={() => setOverlay("aiKey")}>AI 키 설정</Button>
                  )}
                  <Button onClick={closeOverlay}>단어 다시 고르기</Button>
                  <Button variant="primary" onClick={generate}>
                    같은 조합으로 다시 시도
                  </Button>
                </div>
              </>
            )
          ) : (
            <>
              <h1>{draft.title}</h1>
              <p className="idea-description">
                {draft.category === "음식 개발"
                  ? `${draft.words[0]} 페이스트를 ${draft.words[1]} 반죽으로 감싸 구운 ${draft.words[2]} 위에 올린 한입 디저트. 단맛, 고소함, 쌉싸름함이 차례로 느껴지도록 층을 나눠요.`
                  : draft.summary}
              </p>
              <div className="idea-reason">
                <strong>조합 이유</strong>
                <p>{draft.sections[4].body}</p>
              </div>
              <p className="muted caption">
                AI 생성 연결 전의 예시 초안이에요. 사실 여부와 실현 가능성은
                직접 확인해 주세요.
              </p>
              <div className="idea-actions">
                <Button onClick={generate}>다시 생성</Button>
                <Button variant="primary" onClick={createResult}>
                  이 아이디어로 실행안 만들기
                </Button>
              </div>
            </>
          )}
        </Modal>
      )}
      {overlay === "history" && (
        <Modal
          label="히스토리"
          onClose={closeOverlay}
          className="history-modal"
        >
          <div className="drawer-title">
            <h1>
              히스토리 <span>{preview ? plans.length : historyItems?.length ?? ""}</span>
            </h1>
            <Close onClick={closeOverlay} />
          </div>
          <label className="history-search">
            <Icon name="search" />
            <input
              aria-label="히스토리 검색"
              placeholder="제목이나 단어로 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="history-filters">
            {["전체", ...categoryNames].map((c) => (
              <button
                className={filter === c ? "selected" : ""}
                aria-pressed={filter === c}
                key={c}
                onClick={() => setFilter(c)}
              >
                {c}
              </button>
            ))}
          </div>
          {!preview ? (
            <div className="history-list">
              {historyItems === null ? (
                <div className="history-empty">불러오는 중…</div>
              ) : historyItems.length === 0 ? (
                <div className="history-empty">
                  {search || filter !== "전체" ? "검색 결과가 없어요." : "아직 저장된 아이디어가 없어요."}
                </div>
              ) : (
                historyItems.map((h) => {
                  const members = historyMembers(h);
                  return (
                  <button
                    key={h.type + h.id}
                    className="history-item"
                    onClick={() => {
                      if (!h.resultId) {
                        notify("보관한 아이디어예요. 실행안을 만들면 결과물로 열 수 있어요.");
                        return;
                      }
                      setOverlay(null);
                      go("/result/" + h.resultId);
                    }}
                  >
                    <strong>{h.title}</strong>
                    <span>
                      {h.categoryName} · {h.teamSession ? "팀" : "개인"} · {h.type === "IDEA" ? "보관 아이디어 · " : ""}
                      {dateLabel(h.at)}
                    </span>
                    {members && (
                      <span className="history-members" title={members.title}>
                        <Icon name="users" />
                        {members.shown}
                      </span>
                    )}
                    <span className="history-words">{h.words.join(" · ")}</span>
                  </button>
                  );
                })
              )}
            </div>
          ) : (
          <div className="history-list">
            {historyResults.length === 0 ? (
              <div className="history-empty">검색 결과가 없어요.</div>
            ) : (
              historyResults.map((p, i) => {
                const group =
                  dateLabel(p.created, true) ===
                  dateLabel(new Date().toISOString(), true)
                    ? "오늘"
                    : new Date(p.created).getTime() > Date.now() - 2 * 86400000
                      ? "어제"
                      : "지난주";
                const previous = historyResults[i - 1];
                const prevGroup = previous
                  ? dateLabel(previous.created, true) ===
                    dateLabel(new Date().toISOString(), true)
                    ? "오늘"
                    : new Date(previous.created).getTime() >
                        Date.now() - 2 * 86400000
                      ? "어제"
                      : "지난주"
                  : "";
                return (
                  <div key={p.id}>
                    {group !== prevGroup && (
                      <h2 className="history-group">{group}</h2>
                    )}
                    <button
                      className="history-item"
                      onClick={() => {
                        setOverlay(null);
                        go("/result/" + p.id);
                      }}
                    >
                      <strong>{p.title}</strong>
                      <span>
                        {p.category} ·{" "}
                        {p.id.startsWith("sample") ? "예시" : "개인"} ·{" "}
                        {dateLabel(p.created)}
                      </span>
                      <span className="history-words">
                        {p.words.join(" · ")}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
          )}
          <p className="drawer-footer">
            {preview ? "이 브라우저에 저장된 히스토리예요." : "로그인한 계정에 저장된 히스토리예요."}
          </p>
        </Modal>
      )}
      {overlay === "members" && (
        <Modal label="참여자" onClose={closeOverlay} className="members-modal">
          <Close onClick={closeOverlay} />
          <h2>
            참여자{" "}
            <span className="muted caption">
              {memberCount}명 · 온라인 {onlineCount}
            </span>
          </h2>
          {session.members && !preview && (
            <>
              {session.members.map((m) => {
                const online = m.online ?? true;
                return (
                <div className="member-row" key={m.name + m.joinedAt}>
                  <span className="avatar" style={{ borderColor: memberColor(m.userId) }}>
                    {m.name.slice(0, 1)}
                  </span>
                  <div>
                    <strong>
                      <span className={`presence-dot ${online ? "on" : "off"}`} aria-hidden="true" />
                      {m.name} {m.me && "(나)"}
                    </strong>
                    <p>
                      {online ? "온라인" : "오프라인"} · {dateLabel(m.joinedAt)}{" "}
                      {m.role === "OWNER" ? "생성" : "입장"}
                    </p>
                  </div>
                  <span className={`role-tag ${m.role === "OWNER" ? "" : "guest"}`}>
                    {m.role === "OWNER" ? "방장" : "팀원"}
                  </span>
                </div>
                );
              })}
              <div className="invite-row">
                <div>
                  <p>{session.code ? "팀 코드로 팀원을 초대해요" : "로그인하면 팀 코드로 팀원을 초대할 수 있어요"}</p>
                  <span className="mono">{session.code || "------"}</span>
                </div>
                {session.code ? (
                  <Button onClick={() => copy(session.code, "팀 코드를 복사했어요.")}>
                    <Icon name="copy" />
                    코드 복사
                  </Button>
                ) : (
                  <Button onClick={() => setOverlay("login")}>로그인</Button>
                )}
              </div>
            </>
          )}
          {(preview || !session.members) && (
          <>
          <div className="member-row">
            <span className="avatar" style={{ borderColor: MEMBER_COLORS[0] }}>
              {preview ? "김" : (shownUser || "게스트").slice(0, 1)}
            </span>
            <div>
              <strong>
                <span className="presence-dot on" aria-hidden="true" />
                {preview ? "김방장" : shownUser || "게스트"} {preview !== "21" && "(나)"}
              </strong>
              <p>온라인 · {dateLabel(session.created).split(" ")[1]} 생성</p>
            </div>
            <span className="role-tag">방장</span>
          </div>
          {session.team && (
            <div className="member-row">
              <span className="avatar" style={{ borderColor: MEMBER_COLORS[1] }}>
                이
              </span>
              <div>
                <strong>
                  <span className="presence-dot on" aria-hidden="true" />
                  이팀원 {preview === "21" && "(나)"}
                </strong>
                <p>온라인 · 14:32 입장</p>
              </div>
              <span className="role-tag guest">팀원</span>
            </div>
          )}
          <div className="invite-row">
            <div>
              <p>팀 코드로 팀원을 초대해요</p>
              <span className="mono">{session.code}</span>
            </div>
            <Button onClick={() => copy(session.code, "팀 코드를 복사했어요.")}>
              <Icon name="copy" />
              코드 복사
            </Button>
          </div>
          <p className="demo-note small">
            팀 참여는 데모이며 실시간으로 연결되지 않아요.
          </p>
          {!session.team && (
            <button
              className="text-link"
              onClick={() => {
                updateSession({ ...session, team: true });
                setOverlay(null);
                notify("이팀원님이 입장했어요. (참여 알림 데모)");
              }}
            >
              팀원 입장 데모 보기
            </button>
          )}
          </>
          )}
        </Modal>
      )}
      {overlay === "delete" && result && (
        <Modal
          label="결과물 삭제 확인"
          onClose={closeOverlay}
          className="confirm-modal delete-confirm"
        >
          <h2>이 결과물을 삭제할까요?</h2>
          <p>
            이 브라우저의 히스토리에서 사라지며
            <br />
            되돌릴 수 없어요.
          </p>
          <div>
            <Button onClick={closeOverlay}>취소</Button>
            <Button
              variant="dark"
              onClick={async () => {
                if (!preview && result.resultId) {
                  try {
                    await api.deleteResult(result.resultId);
                  } catch (e) {
                    notify(errorText(e));
                    return;
                  }
                } else updatePlans(plans.filter((p) => p.id !== result.id));
                setOverlay(null);
                go("/session");
                notify("결과물을 삭제했어요.");
              }}
            >
              삭제
            </Button>
          </div>
        </Modal>
      )}
      {overlay === "treeReset" && (
        <Modal label="트리 초기화 확인" onClose={closeOverlay} className="confirm-modal">
          <h2>트리를 초기화할까요?</h2>
          <p>
            {keepFixed && session.words.length > 0
              ? `고정한 단어 ${session.words.length}개(${session.words.join(", ")})는 하위 카테고리 바로 아래로 올리고, 나머지 단어를 지워요.`
              : `${session.category}에서 뻗은 단어와 고정한 단어가 모두 지워지고, 처음처럼 새 단어를 다시 뻗어요.`}
            {session.team ? " 팀원의 트리도 함께 초기화돼요." : ""}
          </p>
          <label className="reset-keep" style={{ opacity: session.words.length ? 1 : 0.5 }}>
            <input
              type="checkbox"
              checked={keepFixed && session.words.length > 0}
              disabled={session.words.length === 0}
              onChange={(e) => setKeepFixed(e.target.checked)}
            />
            고정한 단어는 남기기
            {session.words.length === 0 && <small> (고정한 단어가 없어요)</small>}
          </label>
          <div>
            <Button onClick={closeOverlay}>취소</Button>
            <Button variant="dark" onClick={resetTree}>
              초기화
            </Button>
          </div>
        </Modal>
      )}
      {overlay === "aiKey" && (
        <AiKeyModal
          state={aiKey}
          hasKey={hasGeminiKey}
          required={needKey}
          onClose={closeOverlay}
          onChange={setHasGeminiKey}
          onState={setAiKey}
          notify={notify}
        />
      )}
      {overlay === "category" && (
        <CategoryModal
          editing={editingCategory}
          onClose={() => {
            setOverlay(null);
            setEditingCategory(null);
          }}
          onSaved={saveCategory}
          onDelete={removeCategory}
        />
      )}
      {overlay === "save" && (
        <Modal label="로그인 안내" onClose={closeOverlay} className="confirm-modal">
          <h2>로그인하고 저장할까요?</h2>
          <p>{saveMessage}</p>
          <div>
            <Button onClick={closeOverlay}>나중에</Button>
            <Button variant="dark" onClick={() => setOverlay("login")}>
              로그인
            </Button>
            <Button variant="primary" onClick={() => setOverlay("signup")}>
              회원가입
            </Button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          {toastAction && (
            <button className="toast-action" onClick={toastAction.run}>
              {toastAction.label}
            </button>
          )}
          <button
            aria-label="알림 닫기"
            onClick={() => {
              setToast("");
              setToastAction(null);
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
/** 나만의 카테고리 만들기·수정 창 (이름 + 하위 카테고리 3개) */
function CategoryModal({
  editing,
  onClose,
  onSaved,
  onDelete,
}: {
  /** null이면 새로 만들기, 있으면 그 카테고리 수정 */
  editing: api.CategoryDto | null;
  onClose: () => void;
  onSaved: (c: api.CategoryDetail, isEdit: boolean) => void;
  onDelete: (c: api.CategoryDto) => void;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [roots, setRoots] = useState<string[]>(["", "", ""]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(!!editing);
  const [deleting, setDeleting] = useState(false);
  // 수정할 때 하위 카테고리는 목록에 없어서 따로 읽어 온다
  useEffect(() => {
    if (!editing) return;
    api
      .categoryRoots(editing.id)
      .then((t) => setRoots(t.groups.map((g) => g.text)))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, [editing]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const trimmedName = name.trim();
    const trimmedRoots = roots.map((r) => r.trim());
    if (!trimmedName) {
      setError("카테고리 이름을 입력해 주세요.");
      return;
    }
    if (trimmedName.length > 20) {
      setError("카테고리 이름은 20자까지 입력할 수 있어요.");
      return;
    }
    if (trimmedRoots.some((r) => !r)) {
      setError("하위 카테고리 3개를 모두 입력해 주세요.");
      return;
    }
    if (trimmedRoots.some((r) => r.length > 20)) {
      setError("하위 카테고리 이름은 20자까지 입력할 수 있어요.");
      return;
    }
    if (new Set(trimmedRoots.map((r) => r.replace(/\s+/g, "").toLowerCase())).size !== 3) {
      setError("하위 카테고리 이름이 서로 겹치지 않게 써 주세요.");
      return;
    }
    setPending(true);
    try {
      const c = editing
        ? await api.updateCategory(editing.id, trimmedName, trimmedRoots)
        : await api.createCategory(trimmedName, trimmedRoots);
      onSaved(c, !!editing);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal
      label={editing ? "카테고리 수정" : "카테고리 만들기"}
      onClose={onClose}
      className="auth-modal category-modal"
    >
      <Close onClick={onClose} />
      <h1>{deleting ? "카테고리 삭제" : editing ? "카테고리 수정" : "카테고리 만들기"}</h1>
      {deleting ? (
        <>
          <p className="auth-description">
            '{editing?.name}' 카테고리를 지울까요? 목록에서만 사라지고, 이미 만든 아이디어와
            결과물은 그대로 남아요.
          </p>
          <div className="category-confirm">
            <Button type="button" onClick={() => setDeleting(false)} disabled={pending}>
              취소
            </Button>
            <Button
              variant="dark"
              type="button"
              disabled={pending}
              onClick={() => editing && onDelete(editing)}
            >
              {pending ? "지우는 중…" : "삭제"}
            </Button>
          </div>
        </>
      ) : (
      <>
      <p className="auth-description">
        {editing
          ? "이름과 하위 카테고리 3개를 고쳐 주세요."
          : "나만의 분야를 만들고, 그 안에 하위 카테고리 3개를 정해 주세요."}
      </p>
      <form onSubmit={submit} noValidate>
        <label>
          카테고리 이름
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 반려동물 돌봄"
            maxLength={20}
            required
            autoComplete="off"
          />
        </label>
        {[0, 1, 2].map((i) => (
          <label key={i}>
            하위 카테고리 {i + 1}
            <input
              value={roots[i] ?? ""}
              onChange={(e) =>
                setRoots((prev) => prev.map((r, n) => (n === i ? e.target.value : r)))
              }
              placeholder={["예: 사료", "예: 산책", "예: 병원"][i]}
              maxLength={20}
              required
              autoComplete="off"
            />
          </label>
        ))}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <Button variant="primary" className="large full" type="submit" disabled={pending || loading}>
          {pending ? "저장하는 중…" : loading ? "불러오는 중…" : editing ? "수정하기" : "만들기"}
        </Button>
        {editing && (
          <Button
            className="large full"
            type="button"
            disabled={pending}
            onClick={() => setDeleting(true)}
          >
            이 카테고리 삭제
          </Button>
        )}
      </form>
      </>
      )}
    </Modal>
  );
}
function AiKeyModal({
  state,
  hasKey,
  required,
  onClose,
  onChange,
  onState,
  notify,
}: {
  state: AiKeyState;
  hasKey: boolean;
  /** 키가 없으면 AI를 쓸 수 없다는 안내를 띄운다. 창은 항상 닫을 수 있다 */
  required: boolean;
  onClose: () => void;
  onChange: (saved: boolean) => void;
  onState: (s: AiKeyState) => void;
  notify: (message: string, action?: { label: string; run: () => void }) => void;
}) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  /** 확인하지 못해서 저장 여부를 고르는 단계 */
  const [unverified, setUnverified] = useState<string | null>(null);
  const model = aiModel(state.mode);

  /**
   * 키 확인 요청: 저장 전에는 입력값을, 저장 후에는 저장된 키를 헤더로 보낸다.
   * 반환값: 응답 / "rejected"(키 거절) / "unreachable"(확인하지 못함).
   * 저장된 키를 확인할 때만 전역 상태를 바꾼다 (아직 저장 안 된 새 키가 거절돼도 기존 키 상태는 유지).
   */
  async function check(
    target: string | null,
    saved = false,
  ): Promise<api.AiCheck | "rejected" | "unreachable" | null> {
    setChecking(true);
    setError("");
    try {
      return await api.checkAiKey(target);
    } catch (e) {
      if (api.isInvalidAiKey(e)) {
        if (saved) {
          onState({ state: "failed" });
          api.writeAiCheck({ state: "failed" });
        }
        setError("키를 사용할 수 없어요. Gemini API 키를 다시 확인해 주세요.");
        return "rejected";
      }
      if (e instanceof api.ApiError && e.code === "TOO_MANY_KEY_CHECKS") {
        setError("확인 요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.");
      } else if (e instanceof api.ApiError && e.code === "HTTP_404") {
        setError("백엔드에 키 확인 기능이 아직 없어요. 백엔드를 최신 버전으로 업데이트한 뒤 다시 시도해 주세요.");
      } else {
        setError("지금은 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      }
      return "unreachable";
    } finally {
      setChecking(false);
    }
  }

  function persist(value: string, message: string) {
    try {
      api.saveGeminiKey(value);
      setKey("");
      setUnverified(null);
      onChange(true);
      onClose();
      notify(message);
      return true;
    } catch {
      setError("브라우저에 키를 저장하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.");
      return false;
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const value = key.trim();
    if (!/^[A-Za-z0-9_.-]{20,256}$/.test(value)) {
      setError("키 형식을 확인해 주세요. 영문·숫자·_-. 조합으로 20자 이상 입력해야 해요.");
      return;
    }
    // 저장 전에 연결을 확인한다
    const r = await check(value);
    // 키가 거절되면 저장하지 않고 입력값은 그대로 둔다 (고쳐서 다시 시도할 수 있게)
    if (r === "rejected" || r === null) return;
    // 확인하지 못했으면 키가 틀렸다고 단정하지 않고 저장 여부를 사용자가 고르게 한다
    if (r === "unreachable") {
      setUnverified(value);
      return;
    }
    if (!r.aiEnabled) {
      setError("키를 사용할 수 없어요. Gemini API 키를 다시 확인해 주세요.");
      return;
    }
    api.writeAiCheck({ state: "ok", mode: r.mode, source: r.source });
    onState({ state: "ok", mode: r.mode, source: r.source });
    persist(
      value,
      `AI 키 연결됨${aiModel(r.mode) ? ` (${aiModel(r.mode)})` : ""}. 다음 AI 요청부터 사용해요.`,
    );
  }

  /** 이미 저장된 키를 다시 확인 */
  async function recheck() {
    const r = await check(api.savedGeminiKey(), true);
    if (r === "rejected" || r === null) return;
    if (r === "unreachable") {
      // 확인하지 못했어도 '확인 실패'로 확정하지 않고 '확인 필요'로만 표시한다
      if (state.state !== "failed") onState({ state: "unknown" });
      return;
    }
    if (r.aiEnabled) {
      onState({ state: "ok", mode: r.mode, source: r.source });
      api.writeAiCheck({ state: "ok", mode: r.mode, source: r.source });
      notify(`AI 키 연결됨${aiModel(r.mode) ? ` (${aiModel(r.mode)})` : ""}.`);
    } else {
      onState({ state: "unset" });
      api.writeAiCheck(null);
      notify("AI 키가 연결되어 있지 않아요. 키를 입력해 주세요.");
    }
  }

  function remove() {
    try {
      api.deleteGeminiKey();
      api.writeAiCheck(null);
      onChange(false);
      onState({ state: "unset" });
      onClose();
      notify("브라우저에 저장된 AI 키를 삭제했어요.");
    } catch {
      setError("키를 삭제하지 못했어요. 브라우저 설정을 확인해 주세요.");
    }
  }

  return (
    <Modal
      label="Gemini API 키 설정"
      onClose={onClose}
      className="auth-modal ai-key-modal"
    >
      <div className="ai-key-head">
        <h1>AI 키 설정</h1>
        <Close onClick={onClose} />
      </div>
      <p className="auth-description">
        입력한 본인의 Gemini API 키로만 AI를 호출해요. 키는 이 브라우저에만 저장되며 서버에 보관되지 않아요.
      </p>
      <p className="ai-key-guide">
        Gemini API Key 발급 링크
        {/* 발급 페이지 주소는 href에 직접 입력 */}
        <a className="ai-key-guide-link" href="https://aistudio.google.com/api-keys" target="_blank" rel="noreferrer">
          &lt;API Key 발급 링크&gt;
        </a>
      </p>
      <details className="ai-key-accordion">
        <summary>발급 및 적용방법 보기</summary>
        <ol className="ai-key-steps">
          <li>위 발급 링크에 접속해요.</li>
          <li>본인 구글 계정으로 로그인해요.</li>
          <li>우측 상단 &apos;(API 키 만들기)&apos; 버튼을 눌러요.</li>
          <li>키 이름 지정 칸에 API 키 이름을 작성해요.</li>
          <li>가져온 프로젝트 선택에서 &apos;(Default Gemini Project)&apos;를 골라요.</li>
          <li>&apos;(키 만들기)&apos; 버튼을 눌러요.</li>
          <li>API 키 세부정보 창에서 &apos;AQ&apos;로 시작하는 키를 복사해요. (키 복사 버튼을 눌러도 돼요)</li>
          <li>복사한 키를 다른 곳에 옮겨 둔 뒤 세부정보 창을 닫아요. (복사하지 않고 닫으면 다음부터는 키를 알 수 없어요)</li>
          <li>이 창으로 돌아와 아래 Gemini API 키 칸에 복사한 키를 입력해요.</li>
          <li>&apos;(키 저장)&apos; 버튼을 눌러요.</li>
        </ol>
      </details>
      {required && (
        <p className="ai-key-required" role="status">
          AI를 쓰려면 Gemini API 키가 필요해요. 키를 입력하면 바로 시작할 수 있어요.
        </p>
      )}
      <p className={`success-note ${state.state === "failed" ? "failed-note" : ""}`} role="status">
        현재 상태: {aiKeyLabel(state)}
        {state.state === "ok" && model && ` · ${model}`}
      </p>
      <form onSubmit={save} noValidate>
        <label>
          Gemini API 키
          <input
            type="password"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setError("");
            }}
            placeholder={hasKey ? "새 키를 입력하면 기존 키를 대체해요" : "Gemini API 키 입력"}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby={error ? "ai-key-error" : undefined}
          />
        </label>
        {error && <p className="field-error" id="ai-key-error" role="alert">{error}</p>}
        {unverified ? (
          <>
            <p className="ai-key-choice">확인하지 못했어요. 그래도 이 키를 저장할까요?</p>
            <Button
              variant="primary"
              className="large full"
              type="button"
              onClick={() => {
                onState({ state: "unknown" });
                api.writeAiCheck(null);
                persist(unverified, "키를 저장했어요. 다음 AI 요청 때 키를 다시 확인해요.");
              }}
            >
              그래도 저장
            </Button>
            <Button className="large full" type="button" onClick={() => setUnverified(null)}>
              다시 확인
            </Button>
          </>
        ) : (
          <Button variant="primary" className="large full" type="submit" disabled={!key.trim() || checking}>
            {checking ? "확인하는 중…" : "키 저장"}
          </Button>
        )}
        {hasKey && (
          <>
            <Button className="large full" type="button" onClick={recheck} disabled={checking}>
              {checking ? "확인하는 중…" : "연결 확인"}
            </Button>
            <Button className="large full" type="button" onClick={remove}>
              키 삭제
            </Button>
          </>
        )}
      </form>
      <p className="auth-demo">
        HTTPS 연결에서만 전송해요. 공용 PC에서는 사용 후 반드시 키를 삭제해 주세요.
      </p>
    </Modal>
  );
}
function AuthModal({
  type,
  onClose,
  onType,
  onSuccess,
  notify,
}: {
  type: "login" | "signup" | "reset";
  onClose: () => void;
  onType: (o: Overlay) => void;
  onSuccess: (name: string) => void;
  notify: (s: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("이메일 주소를 확인해 주세요.");
      return;
    }
    if (type === "reset") {
      try {
        await api.passwordReset(email);
        setSent(true);
        notify("비밀번호 재설정 요청을 접수했어요.");
      } catch (err) {
        setError(errorText(err));
      }
      return;
    }
    if (password.length < 8) {
      setError("비밀번호를 8자 이상 입력해 주세요.");
      return;
    }
    if (type === "signup" && !name.trim()) {
      setError("이름을 입력해 주세요.");
      return;
    }
    setPending(true);
    try {
      if (type === "signup") await api.signup(email, password, name.trim());
      else await api.login(email, password);
      onSuccess(api.signedInName() || name.trim());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }
  const title =
    type === "login"
      ? "다시 만나서 반가워요"
      : type === "signup"
        ? "treeplan 시작하기"
        : "비밀번호 찾기";
  return (
    <Modal label={title} onClose={onClose} className="auth-modal">
      <Close onClick={onClose} />
      <img className="auth-mark" src={asset("bda8c.svg")} alt="" />
      <h1>{title}</h1>
      <p className="auth-description">
        {type === "reset"
          ? "가입한 이메일로 비밀번호 재설정 안내를 보내 드려요."
          : "로그인하면 만든 아이디어를 히스토리에 저장하고 팀 코드로 함께 작업할 수 있어요."}
      </p>
      <form onSubmit={submit} noValidate>
        <label>
          이메일
          <input
            autoComplete="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        {type === "signup" && (
          <label>
            이름
            <input
              autoComplete="nickname"
              placeholder="김방장"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              required
            />
          </label>
        )}
        {type !== "reset" && (
          <label>
            비밀번호
            <span className="password-field">
              <input
                autoComplete={
                  type === "signup" ? "new-password" : "current-password"
                }
                type={show ? "text" : "password"}
                placeholder="8자 이상"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="button" onClick={() => setShow(!show)}>
                {show ? "숨김" : "표시"}
              </button>
            </span>
          </label>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {sent && (
          <p className="success-note" role="status">
            재설정 안내 요청을 접수했어요.
            <br />
            지금은 메일 발송 기능이 없어 실제 메일은 가지 않아요.
          </p>
        )}
        <Button variant="primary" className="large full" type="submit" disabled={pending}>
          {type === "login"
            ? "이메일로 계속하기"
            : type === "signup"
              ? "가입하고 계속하기"
              : "재설정 안내 받기"}
        </Button>
      </form>
      <div className="auth-links">
        {type !== "login" && (
          <button
            onClick={() => {
              onType("login");
              setError("");
            }}
          >
            로그인으로
          </button>
        )}
        {type !== "signup" && (
          <button
            onClick={() => {
              onType("signup");
              setError("");
            }}
          >
            회원가입
          </button>
        )}
        {type !== "reset" && (
          <button
            onClick={() => {
              onType("reset");
              setError("");
            }}
          >
            비밀번호 찾기
          </button>
        )}
      </div>
      <p className="auth-demo">
        로그인하면 지금까지 로그인 없이 만든 결과도 내 히스토리로 옮겨져요.
      </p>
    </Modal>
  );
}
function ResponsiveGuide() {
  const rows = [
    ["구간", "≥ 768px (시안 1440)", "≤ 767px (시안 390)"],
    [
      "헤더",
      "로고 · 태그라인 · 이름 · 로그아웃 · 히스토리",
      "로고 + 히스토리 아이콘 + ⋯ 메뉴",
    ],
    [
      "세션 바",
      "제목 · 팀 코드 · 참여자",
      "짧은 제목 · 참여자 수 · 팀 코드(복사)",
    ],
    [
      "분야 선택",
      "상단 띠 한 줄: 제목 + 버튼 3개 + 안내",
      "제목 줄 + 버튼 줄 2단",
    ],
    ["단어 트리", "100%, 루트 중앙 정렬", "62%, 핀치 확대 · 드래그 이동"],
    ["캔버스 도구", "우상단 가로 막대", "우하단 세로 막대"],
    ["이번 조합", "하단 바 한 줄", "바텀 시트: 단어 칩 3 + 다시 뽑기 · 생성"],
    ["아이디어 팝업", "가운데 모달 600", "바텀 시트, 주요 버튼 전체 폭"],
    [
      "확인 창 · 알림",
      "가운데 확인 창, 알림은 조합 바 위",
      "가운데 확인 창(342), 알림은 시트 위",
    ],
    ["로그인 · 가입", "가운데 모달 440", "바텀 시트(전체 폭)"],
    ["히스토리", "오른쪽 드로어 400", "오른쪽에서 들어오는 전체 화면"],
    ["결과물", "문서 콘텐츠 폭 760 가운데", "한 열 + 하단 고정 동작 바"],
  ];
  return (
    <main className="responsive-guide">
      <h1>반응형 규칙</h1>
      <p>
        웹과 모바일 모두 같은 단계(시작 → 분야 → 트리 → 조합 → 생성 → 실행안)를
        밟고, 모바일은 보조 정보를 메뉴와 바텀 시트로 접어요.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th />
              <th>Web</th>
              <th>Mobile</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                {r.map((c, i) =>
                  i === 0 ? <th key={i}>{c}</th> : <td key={i}>{c}</td>,
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a href="#/screens" className="text-link">
        전체 화면 목록
      </a>
    </main>
  );
}
