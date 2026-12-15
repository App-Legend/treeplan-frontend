// 실시간 알림 받기 (서버 → 화면). 서버의 STOMP 채널 /api/ws 에 브라우저 기본 WebSocket으로 붙는다.
// 세션(작업방)마다 /topic/sessions/{id}/events 를 구독하고, 팀원이 한 일을 알림으로 받는다.
// 화면은 기본적으로 듣기만 한다. 예외로 참여자 커서(편집 중 표시)만 서버가 받아 준다.
// 연결이 끊기면 3초 뒤 다시 붙는다.

export type SessionEvent = {
  type:
    | "MEMBER_JOINED"
    | "MEMBER_LEFT"
    | "MEMBER_ONLINE"
    | "MEMBER_OFFLINE"
    | "TREE_EXPANDED"
    | "TREE_RESET"
    | "WORDS_PINNED"
    | "RESULT_CREATED"
    | "RESULT_UPDATED"
    | "PRESENCE"
    | "SESSION_CLOSED";
  sessionId: number;
  at: string;
  data: Record<string, unknown>;
};

/** 서버 PresenceMessages.Message 에 맞춘 형식. resultId 가 없고 categoryId 가 있으면 단어 트리용이다 */
export type PresenceMessage = {
  /** 결과물 화면용 */
  resultId?: number;
  itemKey?: string;
  state: "VIEWING" | "EDITING" | "IDLE";
  cursor?: number;
  /** 단어 트리용: 분야 번호와 가리키는 단어(없으면 트리만 보는 중) */
  categoryId?: number;
  wordId?: number;
};

const NUL = "\u0000";

function frame(command: string, headers: Record<string, string>, body = "") {
  return (
    command +
    "\n" +
    Object.entries(headers)
      .map(([k, v]) => `${k}:${v}`)
      .join("\n") +
    "\n\n" +
    body +
    NUL
  );
}

export type SessionSubscription = {
  /** 구독과 전송을 모두 끊고, 남은 커서 상태를 지운다 */
  close: () => void;
  /** 참여자 커서·편집 중 상태를 팀원에게 보낸다 */
  sendPresence: (message: PresenceMessage) => void;
};

/** 세션 알림 구독과 참여자 커서 전송을 시작한다 */
export function subscribeSession(
  sessionId: number,
  getToken: () => string | undefined,
  onEvent: (e: SessionEvent) => void,
): SessionSubscription {
  let ws: WebSocket | null = null;
  let stopped = false;
  let connected = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  // 연결 전에 온 커서 메시지는 마지막 것만 보관했다가 연결되면 보낸다
  let pending: PresenceMessage | null = null;

  const send = (message: PresenceMessage) => {
    const body = JSON.stringify(message);
    ws!.send(
      frame(
        "SEND",
        { destination: `/app/sessions/${sessionId}/presence`, "content-type": "application/json" },
        body,
      ),
    );
  };

  const connect = () => {
    const token = getToken();
    if (stopped) return;
    // 로그인·게스트 토큰이 아직 없으면(첫 요청 전) 조금 뒤에 다시 붙는다
    if (!token) {
      retry = setTimeout(connect, 3000);
      return;
    }
    // VITE_API_BASE가 있으면 그 백엔드로, 없으면 배포 기준 경로 아래의 api/ws로 붙는다
    const url = new URL(((import.meta.env.VITE_API_BASE as string | undefined) ?? `${import.meta.env.BASE_URL}api`) + "/ws", location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(url);
    ws.onopen = () => {
      ws!.send(frame("CONNECT", { "accept-version": "1.2", "heart-beat": "0,0", Authorization: "Bearer " + token }));
    };
    ws.onmessage = (msg) => {
      for (const raw of String(msg.data).split(NUL)) {
        const text = raw.replace(/^\n+/, "");
        if (!text) continue;
        const command = text.slice(0, text.indexOf("\n"));
        const body = text.slice(text.indexOf("\n\n") + 2);
        if (command === "CONNECTED") {
          connected = true;
          ws!.send(frame("SUBSCRIBE", { id: "s-" + sessionId, destination: `/topic/sessions/${sessionId}/events` }));
          if (pending) {
            send(pending);
            pending = null;
          }
        } else if (command === "MESSAGE") {
          try {
            onEvent(JSON.parse(body) as SessionEvent);
          } catch {
            /* 형식이 다른 메시지는 무시 */
          }
        }
      }
    };
    ws.onclose = () => {
      connected = false;
      if (!stopped) retry = setTimeout(connect, 3000);
    };
  };

  connect();
  return {
    close() {
      stopped = true;
      if (retry) clearTimeout(retry);
      ws?.close();
    },
    sendPresence(message: PresenceMessage) {
      if (stopped) return;
      if (connected && ws?.readyState === WebSocket.OPEN) {
        send(message);
      } else {
        pending = message;
      }
    },
  };
}
