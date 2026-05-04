"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_REASONING_EFFORT,
  normalizeReasoningEffort,
  type ReasoningEffort,
} from "./reasoning-effort";

export type { ReasoningEffort };
export { DEFAULT_REASONING_EFFORT, normalizeReasoningEffort };

export type PaperChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type PaperChatSession = {
  id: string;
  title: string;
  messages: PaperChatMessage[];
  updatedAt: number;
};

type PaperEntry = {
  activeId: string;
  sessions: PaperChatSession[];
};

export type PaperChatStore = {
  v: 1;
  papers: Record<string, PaperEntry>;
  reasoningEffort: ReasoningEffort;
};

const STORAGE_KEY = "research-god-paper-chats-v1";

function newSession(): PaperChatSession {
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const now = Date.now();
  return {
    id,
    title: "New chat",
    messages: [],
    updatedAt: now,
  };
}

function defaultPaperEntry(): PaperEntry {
  const first = newSession();
  return { activeId: first.id, sessions: [first] };
}

function ensurePaper(store: PaperChatStore, paperId: string): PaperChatStore {
  if (store.papers[paperId]) return store;
  return {
    ...store,
    papers: {
      ...store.papers,
      [paperId]: defaultPaperEntry(),
    },
  };
}

export function loadPaperChatStore(): PaperChatStore {
  if (typeof window === "undefined") {
    return {
      v: 1,
      papers: {},
      reasoningEffort: DEFAULT_REASONING_EFFORT,
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        v: 1,
        papers: {},
        reasoningEffort: DEFAULT_REASONING_EFFORT,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PaperChatStore>;
    if (parsed?.v !== 1 || typeof parsed !== "object") {
      return {
        v: 1,
        papers: {},
        reasoningEffort: DEFAULT_REASONING_EFFORT,
      };
    }
    const effort = normalizeReasoningEffort(parsed.reasoningEffort);
    return {
      v: 1,
      papers: typeof parsed.papers === "object" && parsed.papers ? parsed.papers : {},
      reasoningEffort: effort,
    };
  } catch {
    return {
      v: 1,
      papers: {},
      reasoningEffort: DEFAULT_REASONING_EFFORT,
    };
  }
}

export function savePaperChatStore(store: PaperChatStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota / private mode
  }
}

function sessionTitleFromFirstUserMessage(messages: PaperChatMessage[]): string {
  const first = messages.find((m) => m.role === "user");
  if (!first?.content?.trim()) return "New chat";
  const t = first.content.trim().replace(/\s+/g, " ");
  return t.length > 48 ? `${t.slice(0, 47)}…` : t;
}

export function usePaperChatSessions(paperId: string) {
  const [store, setStore] = useState<PaperChatStore>(() =>
    ensurePaper(loadPaperChatStore(), paperId)
  );

  useEffect(() => {
    savePaperChatStore(store);
  }, [store]);

  const paperEntry = store.papers[paperId]!;

  const activeSession = useMemo(
    () => paperEntry.sessions.find((s) => s.id === paperEntry.activeId),
    [paperEntry]
  );

  const setReasoningEffort = useCallback((effort: ReasoningEffort) => {
    setStore((prev) => ({ ...prev, reasoningEffort: effort }));
  }, []);

  const selectSession = useCallback(
    (sessionId: string) => {
      setStore((prev) => {
        const entry = prev.papers[paperId];
        if (!entry?.sessions.some((s) => s.id === sessionId)) return prev;
        return {
          ...prev,
          papers: {
            ...prev.papers,
            [paperId]: { ...entry, activeId: sessionId },
          },
        };
      });
    },
    [paperId]
  );

  const newChat = useCallback(() => {
    const session = newSession();
    setStore((prev) => {
      const entry = prev.papers[paperId] ?? defaultPaperEntry();
      return {
        ...prev,
        papers: {
          ...prev.papers,
          [paperId]: {
            activeId: session.id,
            sessions: [session, ...entry.sessions],
          },
        },
      };
    });
  }, [paperId]);

  const commitMessages = useCallback(
    (messages: PaperChatMessage[]) => {
      setStore((prev) => {
        const entry = prev.papers[paperId];
        if (!entry) return prev;
        const title = sessionTitleFromFirstUserMessage(messages);
        const now = Date.now();
        const sessions = entry.sessions.map((s) =>
          s.id === entry.activeId ? { ...s, messages, title, updatedAt: now } : s
        );
        return {
          ...prev,
          papers: {
            ...prev.papers,
            [paperId]: { ...entry, sessions },
          },
        };
      });
    },
    [paperId]
  );

  const sortedSessions = useMemo(
    () => [...paperEntry.sessions].sort((a, b) => b.updatedAt - a.updatedAt),
    [paperEntry.sessions]
  );

  return {
    sessions: sortedSessions,
    activeSessionId: paperEntry.activeId,
    activeMessages: activeSession?.messages ?? [],
    reasoningEffort: store.reasoningEffort,
    setReasoningEffort,
    selectSession,
    newChat,
    commitMessages,
  };
}
