import { NextRequest } from "next/server";
import { getOpenAIClient } from "@/lib/openai";
import {
  buildSystemPrompt,
  parseReferences,
  resolveReferencesToPages,
} from "@/lib/chat";
import type { PageText } from "@/lib/chat";
import { normalizeReasoningEffort } from "@/lib/reasoning-effort";
import type { ReasoningEffort as ApiReasoningEffort } from "openai/resources/shared";

const MODEL = "gpt-5-mini";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { paperTitle, messages, paperContext, reasoningEffort } = body;

  if (!paperTitle || !messages) {
    return new Response(JSON.stringify({ error: "Missing fields" }), { status: 400 });
  }

  const pages = (paperContext as PageText[]) || [];
  if (pages.length === 0) {
    console.warn("[chat] No paper context received — model will hallucinate");
  } else {
    const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);
    console.log(`[chat] Paper context: ${pages.length} pages, ${totalChars} chars`);
  }

  const effort = normalizeReasoningEffort(reasoningEffort) as ApiReasoningEffort;

  const client = getOpenAIClient();
  const systemPrompt = buildSystemPrompt(paperTitle, pages);

  const stream = await client.chat.completions.create({
    model: MODEL,
    messages: [
      { role: "system" as const, content: systemPrompt },
      ...messages,
    ],
    stream: true,
    reasoning_effort: effort,
  });

  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      let fullContent = "";

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content || "";
        fullContent += delta;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "delta", content: delta })}\n\n`)
        );
      }

      console.log(`[chat] Raw tail (500): ...${fullContent.slice(-500)}`);
      const { cleanContent, references: parsedReferences } = parseReferences(fullContent);
      const references = resolveReferencesToPages(parsedReferences, pages);
      console.log(`[chat] Parsed ${references.length} references:`, JSON.stringify(references, null, 2));

      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: "done", content: cleanContent, references })}\n\n`
        )
      );
      controller.close();
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
