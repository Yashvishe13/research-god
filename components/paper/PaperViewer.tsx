"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { PaperResult } from "@/lib/types";
import type { HighlightReference, PageText } from "@/lib/chat";
import { usePaperChatSessions } from "@/lib/paper-chat-sessions";
import ChatPanel from "./ChatPanel";
import ChatSessionSidebar from "./ChatSessionSidebar";

const PdfPanel = dynamic(() => import("./PdfPanel"), { ssr: false });

const SPLIT_STORAGE_KEY = "research-god-paper-split";
const SPLIT_MIN = 0.28;
const SPLIT_MAX = 0.72;
const SPLIT_DEFAULT = 0.42;

function readStoredSplit(): number {
  if (typeof window === "undefined") return SPLIT_DEFAULT;
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return SPLIT_DEFAULT;
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) return SPLIT_DEFAULT;
    return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, n));
  } catch {
    return SPLIT_DEFAULT;
  }
}

interface PaperViewerProps {
  paper: PaperResult;
}

export default function PaperViewer({ paper }: PaperViewerProps) {
  const {
    sessions,
    activeSessionId,
    selectSession,
    newChat,
    reasoningEffort,
    setReasoningEffort,
    activeMessages,
    commitMessages,
  } = usePaperChatSessions(paper.id);
  const [chatStreaming, setChatStreaming] = useState(false);
  const [pageTexts, setPageTexts] = useState<PageText[]>([]);
  const [highlights, setHighlights] = useState<HighlightReference[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(
    paper.pdfUrl
      ? `/api/download?url=${encodeURIComponent(paper.pdfUrl)}`
      : ""
  );
  const [resolving, setResolving] = useState(() => !paper.pdfUrl);
  const [resolveFailed, setResolveFailed] = useState(false);

  useEffect(() => {
    if (pdfUrl || resolveFailed) return;

    const params = new URLSearchParams();
    if (paper.arxivId) params.set("paperId", `ArXiv:${paper.arxivId}`);
    if (paper.title) params.set("title", paper.title);

    fetch(`/api/resolve-pdf?${params}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.pdfUrl) {
          setPdfUrl(`/api/download?url=${encodeURIComponent(data.pdfUrl)}`);
        } else {
          setResolveFailed(true);
        }
      })
      .catch(() => setResolveFailed(true))
      .finally(() => setResolving(false));
  }, [pdfUrl, resolveFailed, paper.arxivId, paper.title]);

  const handleTextExtracted = useCallback((pages: PageText[]) => {
    setPageTexts(pages);
    setIsReady(true);
  }, []);

  const handleHighlight = useCallback((refs: HighlightReference[]) => {
    setHighlights(refs);
  }, []);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      setHighlights([]);
      selectSession(sessionId);
    },
    [selectSession]
  );

  const handleNewChat = useCallback(() => {
    setHighlights([]);
    newChat();
  }, [newChat]);

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [chatFraction, setChatFraction] = useState(readStoredSplit);
  const draggingSplitRef = useRef(false);
  const chatFractionRef = useRef(chatFraction);

  useEffect(() => {
    chatFractionRef.current = chatFraction;
  }, [chatFraction]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const w = rect.width;
      if (w <= 0) return;
      const x = e.clientX - rect.left;
      const frac = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, x / w));
      setChatFraction(frac);
    };

    const onUp = () => {
      if (!draggingSplitRef.current) return;
      draggingSplitRef.current = false;
      try {
        localStorage.setItem(SPLIT_STORAGE_KEY, String(chatFractionRef.current));
      } catch {
        // ignore
      }
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const startSplitDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    draggingSplitRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  if (!pdfUrl && resolveFailed) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <div className="text-center">
          <p className="text-gray-500 mb-4">No PDF available for this paper.</p>
          <Link href="/" className="text-blue-600 hover:text-blue-800">
            Back to search
          </Link>
        </div>
      </div>
    );
  }

  if (!pdfUrl && resolving) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <p className="text-gray-500">Finding PDF...</p>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col">
      <div className="px-4 py-2 border-b border-gray-200 bg-white flex items-center gap-4 shrink-0">
        <Link
          href="/"
          className="text-sm text-blue-600 hover:text-blue-800 shrink-0"
        >
          &larr; Back
        </Link>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-gray-900 truncate">
            {paper.title}
          </h1>
          <p className="text-xs text-gray-500 truncate">
            {paper.authors.slice(0, 5).join(", ")}
            {paper.venue && ` · ${paper.venue}`}
          </p>
        </div>
      </div>

      <div
        ref={splitContainerRef}
        className="flex-1 flex flex-row overflow-hidden min-h-0"
      >
        <div
          className="flex min-h-0 min-w-0 shrink-0 border-r border-gray-200"
          style={{ width: `${chatFraction * 100}%` }}
        >
          <ChatSessionSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={handleSelectSession}
            onNewChat={handleNewChat}
            reasoningEffort={reasoningEffort}
            onReasoningEffortChange={setReasoningEffort}
            disabled={chatStreaming}
          />

          <ChatPanel
            paper={paper}
            pageTexts={pageTexts}
            isReady={isReady}
            onHighlight={handleHighlight}
            messages={activeMessages}
            commitMessages={commitMessages}
            reasoningEffort={reasoningEffort}
            onStreamingChange={setChatStreaming}
          />
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize chat and PDF panels"
          onMouseDown={startSplitDrag}
          className="w-2 shrink-0 cursor-col-resize bg-gray-200 hover:bg-blue-400"
        />

        <div className="min-w-0 flex-1 min-h-0">
          <PdfPanel
            pdfUrl={pdfUrl}
            highlights={highlights}
            onTextExtracted={handleTextExtracted}
          />
        </div>
      </div>
    </div>
  );
}
