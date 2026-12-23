// HOLON-META: {"morphic_field":"agent-state:4c67a2b1-6830-44ec-97b1-7c8f93722add"}
/**
 * ofshore-shared-libs/ai/claude.ts
 * Shared Claude AI client for all ofshore.dev apps
 * Usage: import { askClaude, streamClaude, claudeWithTools } from "@/lib/claude"
 */

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

export interface ClaudeMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ClaudeOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  system?: string;
}

const DEFAULT_MODEL = "claude-haiku-4-5-20251001"; // cheapest, fastest

function getKey(): string {
  const key = process.env.ANTHROPIC_API_KEY || "";
  if (!key) throw new Error("ANTHROPIC_API_KEY not set");
  return key;
}

function requestOptions(opts: ClaudeOptions, defaultMaxTokens: number) {
  const maxTokens = opts.maxTokens ?? defaultMaxTokens;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) throw new Error("maxTokens must be between 1 and 8192");
  if (opts.temperature !== undefined && (!Number.isFinite(opts.temperature) || opts.temperature < 0 || opts.temperature > 1)) throw new Error("temperature must be between 0 and 1");
  return { model: opts.model ?? DEFAULT_MODEL, max_tokens: maxTokens, ...(opts.temperature === undefined ? {} : { temperature: opts.temperature }), ...(opts.system ? { system: opts.system } : {}) };
}

/**
 * Single ask - returns string response
 */
export async function askClaude(
  prompt: string,
  opts: ClaudeOptions = {}
): Promise<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": getKey(),
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ ...requestOptions(opts, 1024), messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude API error: ${res.status}`);
  const data = await res.json() as { content?: Array<{ type?: string; text?: string }> };
  const text = data.content?.find((item) => item.type === "text")?.text;
  if (typeof text !== "string") throw new Error("Claude API returned no text content");
  return text;
}

/**
 * Multi-turn conversation
 */
export async function chatClaude(
  messages: ClaudeMessage[],
  opts: ClaudeOptions = {}
): Promise<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": getKey(),
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ ...requestOptions(opts, 2048), messages }),
  });
  if (!res.ok) throw new Error(`Claude API error: ${res.status}`);
  const data = await res.json();
  return data.content[0].text;
}

/**
 * Structured JSON output - parses Claude response as JSON
 */
export async function askClaudeJSON<T = unknown>(
  prompt: string,
  opts: ClaudeOptions = {}
): Promise<T> {
  const text = await askClaude(prompt, {
    ...opts,
    system: (opts.system ?? "") + "\nReturn ONLY valid JSON, no markdown, no explanation.",
  });
  const clean = text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean) as T;
}

/**
 * Streaming response - returns async generator
 */
export async function* streamClaude(
  prompt: string,
  opts: ClaudeOptions = {}
): AsyncGenerator<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": getKey(),
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({ ...requestOptions(opts, 2048), stream: true, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok || !res.body) throw new Error(`Claude stream error: ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (!line.startsWith("data: ")) continue;
        const payload = line.slice(6);
        if (payload === "[DONE]") return;
        const data = JSON.parse(payload) as { type?: string; delta?: { type?: string; text?: string } };
        if (data.type === "error") throw new Error("Claude streaming API returned an error");
        if (data.type === "content_block_delta" && data.delta?.type === "text_delta") yield data.delta.text ?? "";
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}
