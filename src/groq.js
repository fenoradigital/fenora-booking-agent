/**
 * Optional Groq LLM brain (OpenAI-compatible), server-side only.
 *
 * The API key comes from the GROQ_API_KEY environment variable on YOUR
 * server/hosting — never from the browser, never committed to the repo.
 * Groq only answers questions / understands intent. Booking actions still
 * go through the deterministic tools + confirmation gate in src/agent.js:
 * the LLM cannot invent availability, prices, or a confirmed booking.
 *
 * Any failure (no key, rate limit, timeout, error) returns null and the
 * agent falls back to the built-in rule / knowledge-base brain.
 */

import { renderSystemPrompt } from './prompt.js';

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b'; // verified available on the FENORA Groq account
// Reasoning models can spend tokens before the visible reply; keep this
// generous so short answers are not truncated to empty content.
export const DEFAULT_GROQ_MAX_TOKENS = 1024;

const GUARDRAIL = [
  '',
  '# HARD LIMITS (this deployment)',
  '- You only ANSWER questions from the business information above.',
  '- You cannot check live availability, take payment, or confirm, reschedule',
  '  or cancel a booking yourself — the booking system does that after the',
  '  customer confirms a summary. Never say a booking is confirmed.',
  '- Never invent prices, times, offers or policies. If unsure, say so and',
  '  offer the team / WhatsApp.',
  '- Keep replies to 1-3 short sentences, one question at a time.',
].join('\n');

/**
 * createGroqBrain({ apiKey, model, fetchImpl, timeoutMs, maxPerMinute })
 * Returns an llm(message, history, config, context) function compatible
 * with createAgent({ llm }), or null when no key is configured.
 */
export function createGroqBrain({
  apiKey = process.env.GROQ_API_KEY || '',
  model = process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
  baseUrl = process.env.GROQ_BASE_URL || GROQ_BASE_URL,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8000,
  maxPerMinute = 20,
} = {}) {
  if (!apiKey) return null;
  let calls = [];

  return async function groqBrain(message, history = [], config, context = {}) {
    const text = String(message || '').slice(0, 1000).trim();
    if (!text) return null;
    const nowMs = Date.now();
    calls = calls.filter((t) => nowMs - t < 60_000);
    if (calls.length >= maxPerMinute) return null; // rate limit → rule brain
    calls.push(nowMs);

    const messages = [
      { role: 'system', content: renderSystemPrompt(config, context) + GUARDRAIL },
      ...history.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.text || '').slice(0, 1000),
      })),
    ];
    if (!messages.some((m) => m.role === 'user' && m.content === text)) {
      messages.push({ role: 'user', content: text });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, messages, max_tokens: DEFAULT_GROQ_MAX_TOKENS, temperature: 0.3 }),
      });
      if (!res.ok) return null; // 429/5xx/etc → fallback, never fake
      const data = await res.json();
      const reply = data?.choices?.[0]?.message?.content?.trim();
      return reply ? reply.slice(0, 2000) : null;
    } catch {
      return null; // timeout/network → fallback
    } finally {
      clearTimeout(timer);
    }
  };
}

export default createGroqBrain;
