"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import type { HighlightReference } from "@/lib/chat";
import type { PageText } from "@/lib/chat";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfPanelProps {
  pdfUrl: string;
  highlights: HighlightReference[];
  onTextExtracted: (pages: PageText[]) => void;
}

function normalize(s: string): string {
  return s.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function findQuoteInTextLayer(textLayerEl: HTMLElement, quote: string): boolean {
  const walker = document.createTreeWalker(textLayerEl, NodeFilter.SHOW_TEXT);
  let fullText = "";
  const textNodes: { node: Text; start: number }[] = [];

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const content = node.textContent || "";
    textNodes.push({ node, start: fullText.length });
    fullText += content;
  }

  const normFull = normalize(fullText);

  // Try multiple matching strategies
  const normQuote = normalize(quote);
  if (normQuote.length === 0) return false;

  let matchStart = -1;
  let matchLen = 0;

  // Strategy 1: exact normalized match
  matchStart = normFull.indexOf(normQuote);
  matchLen = normQuote.length;

  // Strategy 2: try first 60% of quote
  if (matchStart === -1 && normQuote.length > 15) {
    const partial = normQuote.slice(0, Math.floor(normQuote.length * 0.6));
    matchStart = normFull.indexOf(partial);
    matchLen = partial.length;
  }

  // Strategy 3: try words (at least 4 consecutive words)
  if (matchStart === -1) {
    const words = quote.split(/\s+/).filter((w) => w.length > 2);
    for (let wLen = Math.min(words.length, 6); wLen >= 3; wLen--) {
      for (let wStart = 0; wStart <= words.length - wLen; wStart++) {
        const segment = normalize(words.slice(wStart, wStart + wLen).join(""));
        const idx = normFull.indexOf(segment);
        if (idx !== -1) {
          matchStart = idx;
          matchLen = segment.length;
          break;
        }
      }
      if (matchStart !== -1) break;
    }
  }

  if (matchStart === -1) {
    console.log(`[highlight] No match for: "${quote.slice(0, 60)}..."`);
    return false;
  }

  // Map normalized positions back to original positions
  const normToOrig = buildNormToOrigMap(fullText);
  const origStart = normToOrig[matchStart];
  const origEnd = normToOrig[Math.min(matchStart + matchLen, normToOrig.length - 1)];

  if (origStart === undefined || origEnd === undefined) return false;

  console.log(`[highlight] Match found, wrapping chars ${origStart}-${origEnd}`);

  // Apply highlights
  for (let i = textNodes.length - 1; i >= 0; i--) {
    const { node, start: nodeStart } = textNodes[i];
    if (!node.parentNode) continue;

    const nodeText = node.textContent || "";
    const nodeEnd = nodeStart + nodeText.length;

    if (nodeEnd <= origStart || nodeStart >= origEnd) continue;

    const hlStart = Math.max(0, origStart - nodeStart);
    const hlEnd = Math.min(nodeText.length, origEnd - nodeStart);
    if (hlStart >= hlEnd) continue;

    try {
      const before = nodeText.slice(0, hlStart);
      const middle = nodeText.slice(hlStart, hlEnd);
      const after = nodeText.slice(hlEnd);

      const parent = node.parentNode;
      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));

      const mark = document.createElement("mark");
      mark.className = "chat-highlight";
      mark.textContent = middle;
      frag.appendChild(mark);

      if (after) frag.appendChild(document.createTextNode(after));
      parent.replaceChild(frag, node);
    } catch (err) {
      console.log("[highlight] Wrap error:", err);
    }
  }

  return true;
}

function buildNormToOrigMap(original: string): number[] {
  const map: number[] = [];
  for (let i = 0; i < original.length; i++) {
    if (/[a-z0-9]/i.test(original[i])) {
      map.push(i);
    }
  }
  map.push(original.length);
  return map;
}

function clearChatHighlights(root: ParentNode) {
  root.querySelectorAll("mark.chat-highlight").forEach((el) => {
    const parent = el.parentNode;
    if (parent) {
      parent.replaceChild(document.createTextNode(el.textContent || ""), el);
      parent.normalize();
    }
  });
}

export default function PdfPanel({ pdfUrl, highlights, onTextExtracted }: PdfPanelProps) {
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const extractedRef = useRef(false);

  const onDocumentLoadSuccess = useCallback(
    async (pdf: pdfjs.PDFDocumentProxy) => {
      setNumPages(pdf.numPages);
      setLoading(false);

      if (extractedRef.current) return;
      extractedRef.current = true;

      const pages: PageText[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const text = textContent.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ");
        pages.push({ pageNumber: i, text });
      }
      onTextExtracted(pages);
    },
    [onTextExtracted]
  );

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    clearChatHighlights(root);
    if (highlights.length === 0 || numPages === 0) return;

    let attempts = 0;
    const maxAttempts = 15;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const tryHighlight = () => {
      attempts++;
      let anyFound = false;
      let hasPendingTextLayer = false;
      let scrolledToPage: number | null = null;

      clearChatHighlights(root);

      for (const ref of highlights) {
        const pageNum = Math.trunc(ref.page);
        if (pageNum < 1 || pageNum > numPages) {
          console.log(`[highlight] Skipping invalid page ${ref.page}`);
          continue;
        }

        const pageEl = document.getElementById(`pdf-page-${pageNum}`);
        const textLayer = pageEl?.querySelector(".react-pdf__Page__textContent");
        if (!textLayer || textLayer.children.length === 0) {
          hasPendingTextLayer = true;
          continue;
        }

        const found = findQuoteInTextLayer(textLayer as HTMLElement, ref.quote);
        if (found) {
          console.log(`[highlight] Found "${ref.quote.slice(0, 40)}..." on page ${pageNum}`);
          if (scrolledToPage === null) {
            scrolledToPage = pageNum;
          }
          anyFound = true;
        }
      }

      if ((!anyFound || hasPendingTextLayer) && attempts < maxAttempts) {
        console.log(`[highlight] Waiting for cited page text, retry ${attempts}/${maxAttempts}`);
        timeout = setTimeout(tryHighlight, 500);
        return;
      }

      if (scrolledToPage !== null) {
        const el = document.getElementById(`pdf-page-${scrolledToPage}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };

    timeout = setTimeout(tryHighlight, 500);
    return () => {
      if (timeout) clearTimeout(timeout);
    };
  }, [highlights, numPages]);

  if (error) {
    return (
      <div className="flex items-center justify-center h-full text-red-500">
        Failed to load PDF: {error}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="h-full overflow-y-auto bg-gray-100 p-4">
      {loading && (
        <div className="flex items-center justify-center h-32 text-gray-500">
          Loading PDF...
        </div>
      )}

      <Document
        file={pdfUrl}
        onLoadSuccess={onDocumentLoadSuccess}
        onLoadError={(err) => {
          setError(err.message);
          setLoading(false);
        }}
        loading={null}
      >
        {Array.from({ length: numPages }, (_, i) => {
          const pageNum = i + 1;
          return (
            <div
              key={pageNum}
              id={`pdf-page-${pageNum}`}
              className="mb-4 shadow-lg mx-auto relative"
              style={{ width: "fit-content" }}
            >
              <div className="absolute top-2 right-2 bg-black/50 text-white text-xs px-2 py-1 rounded z-10">
                Page {pageNum}
              </div>
              <Page
                pageNumber={pageNum}
                width={700}
                renderTextLayer={true}
                renderAnnotationLayer={true}
              />
            </div>
          );
        })}
      </Document>
    </div>
  );
}
