"use client";

import { useEffect } from "react";
import type { HighlightReference } from "@/lib/chat";

interface HighlightLayerProps {
  pageNumber: number;
  references: HighlightReference[];
}

function normalize(s: string): string {
  return s.replace(/\s+/g, " ").toLowerCase().trim();
}

export default function HighlightLayer({ pageNumber, references }: HighlightLayerProps) {
  useEffect(() => {
    if (references.length === 0) return;

    console.log(`[highlight] Attempting to highlight ${references.length} refs on page ${pageNumber}`);

    let attempts = 0;
    const maxAttempts = 10;

    const tryHighlight = () => {
      attempts++;
      const pageEl = document.getElementById(`pdf-page-${pageNumber}`);
      const textLayer = pageEl?.querySelector(".react-pdf__Page__textContent");

      if (!textLayer || textLayer.children.length === 0) {
        if (attempts < maxAttempts) {
          console.log(`[highlight] Text layer not ready, retry ${attempts}/${maxAttempts}`);
          setTimeout(tryHighlight, 500);
          return;
        }
        console.log("[highlight] Text layer never appeared, giving up");
        return;
      }

      console.log(`[highlight] Text layer found with ${textLayer.children.length} spans`);
      applyHighlights(textLayer as HTMLElement, references);
    };

    const timeout = setTimeout(tryHighlight, 300);
    return () => clearTimeout(timeout);
  }, [pageNumber, references]);

  return null;
}

function applyHighlights(textLayer: HTMLElement, references: HighlightReference[]) {
  // Clear old highlights
  textLayer.querySelectorAll("mark.chat-highlight").forEach((el) => {
    const parent = el.parentNode;
    if (parent) {
      const text = document.createTextNode(el.textContent || "");
      parent.replaceChild(text, el);
      parent.normalize();
    }
  });

  // Collect all text nodes and build full text
  const textNodes: { node: Text; start: number }[] = [];
  let fullText = "";

  const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const content = node.textContent || "";
    textNodes.push({ node, start: fullText.length });
    fullText += content;
  }

  const normalizedFull = normalize(fullText);
  console.log(`[highlight] Full text length: ${fullText.length}, normalized: ${normalizedFull.length}`);

  for (const ref of references) {
    const normalizedQuote = normalize(ref.quote);
    if (normalizedQuote.length < 3) continue;

    // Try exact normalized match first
    let matchIndex = normalizedFull.indexOf(normalizedQuote);

    // Try shorter substring if full quote fails (take middle 60%)
    if (matchIndex === -1 && normalizedQuote.length > 20) {
      const trimLen = Math.floor(normalizedQuote.length * 0.2);
      const shorter = normalizedQuote.slice(trimLen, -trimLen);
      matchIndex = normalizedFull.indexOf(shorter);
      if (matchIndex !== -1) {
        console.log(`[highlight] Partial match for: "${ref.quote.slice(0, 50)}..."`);
      }
    }

    if (matchIndex === -1) {
      console.log(`[highlight] No match for: "${ref.quote.slice(0, 60)}..."`);
      continue;
    }

    console.log(`[highlight] Match found at index ${matchIndex} for: "${ref.quote.slice(0, 50)}..."`);

    // Map normalized index back to original text position
    const origPositions = buildNormToOrigMap(fullText);
    const origStart = origPositions[matchIndex] ?? 0;
    const origEnd = origPositions[matchIndex + normalizedQuote.length] ?? fullText.length;

    wrapRange(textNodes, origStart, origEnd);
  }
}

function buildNormToOrigMap(original: string): number[] {
  const map: number[] = [];
  let inWhitespace = false;

  for (let i = 0; i < original.length; i++) {
    const isWs = /\s/.test(original[i]);

    if (isWs) {
      if (!inWhitespace) {
        map.push(i);
        inWhitespace = true;
      }
    } else {
      map.push(i);
      inWhitespace = false;
    }
  }

  map.push(original.length);
  return map;
}

function wrapRange(textNodes: { node: Text; start: number }[], start: number, end: number) {
  // Re-collect text nodes since DOM may have changed from previous highlights
  for (let i = textNodes.length - 1; i >= 0; i--) {
    const { node, start: nodeStart } = textNodes[i];
    if (!node.parentNode) continue;

    const nodeText = node.textContent || "";
    const nodeEnd = nodeStart + nodeText.length;

    if (nodeEnd <= start || nodeStart >= end) continue;

    const hlStart = Math.max(0, start - nodeStart);
    const hlEnd = Math.min(nodeText.length, end - nodeStart);

    if (hlStart >= hlEnd) continue;

    try {
      if (hlStart === 0 && hlEnd === nodeText.length) {
        // Whole node — wrap it entirely
        const mark = document.createElement("mark");
        mark.className = "chat-highlight";
        node.parentNode.insertBefore(mark, node);
        mark.appendChild(node);
      } else {
        // Partial node — split and wrap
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
      }
    } catch (err) {
      console.log("[highlight] Wrap error:", err);
    }
  }
}
