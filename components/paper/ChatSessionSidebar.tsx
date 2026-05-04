"use client";

import type { PaperChatSession, ReasoningEffort } from "@/lib/paper-chat-sessions";
import { DEFAULT_REASONING_EFFORT } from "@/lib/paper-chat-sessions";

/** Matches `gpt-5-mini` Chat Completions support. */
const EFFORT_OPTIONS: ReasoningEffort[] = ["minimal", "low", "medium", "high"];

interface ChatSessionSidebarProps {
  sessions: PaperChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  reasoningEffort: ReasoningEffort;
  onReasoningEffortChange: (effort: ReasoningEffort) => void;
  disabled?: boolean;
}

export default function ChatSessionSidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewChat,
  reasoningEffort,
  onReasoningEffortChange,
  disabled = false,
}: ChatSessionSidebarProps) {
  return (
    <div className="flex flex-col h-full w-[200px] shrink-0 border-r border-gray-200 bg-white">
      <div className="p-3 border-b border-gray-200">
        <button
          type="button"
          onClick={() => onNewChat()}
          disabled={disabled}
          className="w-full px-2 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          New chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
          Chats
        </p>
        {sessions.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectSession(s.id)}
            disabled={disabled}
            className={`w-full text-left px-2 py-1.5 rounded-md text-xs truncate transition-colors disabled:opacity-50 ${
              s.id === activeSessionId
                ? "bg-blue-50 text-blue-900 font-medium border border-blue-200"
                : "text-gray-700 hover:bg-gray-50 border border-transparent"
            }`}
            title={s.title}
          >
            {s.title || "New chat"}
          </button>
        ))}
      </div>

      <div className="p-3 border-t border-gray-200 space-y-1">
        <label htmlFor="reasoning-effort" className="text-[10px] font-semibold uppercase text-gray-400">
          Reasoning
        </label>
        <select
          id="reasoning-effort"
          value={reasoningEffort}
          onChange={(e) => onReasoningEffortChange(e.target.value as ReasoningEffort)}
          disabled={disabled}
          className="w-full text-xs border border-gray-300 rounded-md px-2 py-1.5 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        >
          {EFFORT_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === DEFAULT_REASONING_EFFORT ? `${opt} (default)` : opt}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
