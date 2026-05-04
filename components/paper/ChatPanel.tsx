"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import type { HighlightReference, PageText } from "@/lib/chat";
import type { PaperResult } from "@/lib/types";
import type { PaperChatMessage, ReasoningEffort } from "@/lib/paper-chat-sessions";
import ChatMessage from "./ChatMessage";

interface ChatPanelProps {
  paper: PaperResult;
  pageTexts: PageText[];
  isReady: boolean;
  onHighlight: (refs: HighlightReference[]) => void;
  messages: PaperChatMessage[];
  commitMessages: (messages: PaperChatMessage[]) => void;
  reasoningEffort: ReasoningEffort;
  onStreamingChange?: (streaming: boolean) => void;
}

export default function ChatPanel({
  paper,
  pageTexts,
  isReady,
  onHighlight,
  messages,
  commitMessages,
  reasoningEffort,
  onStreamingChange,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamContent]);

  useEffect(() => {
    onStreamingChange?.(isStreaming);
  }, [isStreaming, onStreamingChange]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || isStreaming || !isReady) return;

    const userMessage = input.trim();
    setInput("");
    const nextMessages: PaperChatMessage[] = [
      ...messages,
      { role: "user", content: userMessage },
    ];
    commitMessages(nextMessages);
    setIsStreaming(true);
    setStreamContent("");
    onHighlight([]);

    const chatMessages = nextMessages.map((m) => ({ role: m.role, content: m.content }));

    const body = {
      paperTitle: paper.title,
      messages: chatMessages,
      paperContext: pageTexts,
      reasoningEffort,
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error("Chat request failed");

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let accumulated = "";
      let finalContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        accumulated += decoder.decode(value, { stream: true });
        const lines = accumulated.split("\n");
        accumulated = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (!json) continue;

          try {
            const event = JSON.parse(json);

            if (event.type === "delta") {
              finalContent += event.content;
              setStreamContent(finalContent);
            } else if (event.type === "done") {
              finalContent = event.content || finalContent;
              if (event.references?.length > 0) {
                onHighlight(event.references);
              }
            }
          } catch {
            // skip malformed events
          }
        }
      }

      commitMessages([
        ...nextMessages,
        { role: "assistant", content: finalContent },
      ]);
    } catch (err) {
      console.error("Chat error:", err);
      commitMessages([
        ...nextMessages,
        {
          role: "assistant",
          content: "Sorry, something went wrong. Please try again.",
        },
      ]);
    } finally {
      setIsStreaming(false);
      setStreamContent("");
    }
  }, [
    input,
    isStreaming,
    isReady,
    messages,
    paper.title,
    pageTexts,
    onHighlight,
    commitMessages,
    reasoningEffort,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage();
  };

  return (
    <div className="flex flex-col h-full bg-gray-50 min-w-0 flex-1">
      <div className="px-4 py-3 border-b border-gray-200 bg-white">
        <h3 className="font-semibold text-gray-900 text-sm">Paper Chat</h3>
        <p className="text-xs text-gray-500 truncate">{paper.title}</p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 && !isStreaming && (
          <div className="text-center text-gray-400 text-sm mt-8">
            <p className="mb-2">Ask questions about this paper</p>
            <div className="space-y-1 text-xs">
              <p className="text-gray-300">Try: &quot;What is this paper about?&quot;</p>
              <p className="text-gray-300">Try: &quot;Explain the main contribution&quot;</p>
              <p className="text-gray-300">Try: &quot;What does equation 1 mean?&quot;</p>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <ChatMessage key={i} role={msg.role} content={msg.content} />
        ))}

        {isStreaming && streamContent && (
          <ChatMessage role="assistant" content={streamContent} isStreaming />
        )}

        {isStreaming && !streamContent && (
          <div className="flex justify-start mb-3">
            <div className="bg-white border border-gray-200 rounded-lg px-4 py-2.5 text-sm text-gray-400">
              Thinking...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-gray-200 bg-white">
        {!isReady && (
          <p className="text-xs text-amber-600 mb-2">Extracting PDF text...</p>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isReady ? "Ask about this paper..." : "Loading PDF..."}
            disabled={!isReady || isStreaming}
            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-400"
          />
          <button
            type="submit"
            disabled={!isReady || isStreaming || !input.trim()}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
