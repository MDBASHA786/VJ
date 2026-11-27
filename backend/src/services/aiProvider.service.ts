import { z } from 'zod';
import { env } from '../config/env.js';

export const AiAdvisoryResponseSchema = z.object({
  summary: z.string().min(10).max(1000),
  explanation: z.string().min(10).max(2000),
  keyInsights: z.array(z.string().min(3).max(400)).min(1).max(6),
});

export type AiAdvisoryResponse = z.infer<typeof AiAdvisoryResponseSchema>;

export interface AiProviderAdapter {
  name: string;
  generateJson(prompt: string, timeoutMs: number): Promise<unknown>;
}

export interface AiExplanationResult {
  advisory: AiAdvisoryResponse;
  providerUsed: string;
  executionMode: 'AI_ENHANCED' | 'DETERMINISTIC' | 'FALLBACK';
  fallbackUsed: boolean;
  errorMessage: string | null;
}

/**
 * Gemini API adapter using native fetch with AbortController timeout.
 * Reads API key solely from backend environment variables.
 */
export const geminiAdapter: AiProviderAdapter = {
  name: 'gemini',
  async generateJson(prompt: string, timeoutMs: number): Promise<unknown> {
    if (!env.geminiApiKey) {
      throw new Error('GEMINI_API_KEY not configured');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`Gemini API HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error('Empty Gemini response payload');
      }
      return JSON.parse(rawText);
    } finally {
      clearTimeout(timer);
    }
  },
};

export const aiProviderService = {
  /**
   * Generates a validated AI advisory explanation from calculated operational facts,
   * falling back deterministically if the provider is unconfigured, times out, fails,
   * or returns invalid output.
   */
  async generateAdvisory(params: {
    agentName: string;
    facts: Record<string, unknown>;
    deterministicFallback: AiAdvisoryResponse;
    adapterOverride?: AiProviderAdapter;
  }): Promise<AiExplanationResult> {
    const adapter = params.adapterOverride ?? geminiAdapter;

    // When no API key is configured and no test override is supplied, use deterministic fallback directly
    if (!params.adapterOverride && (!env.geminiApiKey || env.aiProvider === 'deterministic')) {
      return {
        advisory: params.deterministicFallback,
        providerUsed: 'fallback',
        executionMode: 'DETERMINISTIC',
        fallbackUsed: false,
        errorMessage: null,
      };
    }

    const prompt = [
      `You are the ${params.agentName} in RESQ AI, an airline & railway disruption recovery platform.`,
      `Rules: Summarize and explain ONLY the provided operational facts. Never invent seats, flights, trains, crew, assets, or safety approvals.`,
      `Return strict JSON with keys: summary (string), explanation (string), keyInsights (array of 1-5 short strings).`,
      `Calculated Operational Facts:`,
      JSON.stringify(params.facts),
    ].join('\n');

    try {
      const raw = await adapter.generateJson(prompt, env.aiTimeoutMs);
      const parsed = AiAdvisoryResponseSchema.safeParse(raw);
      if (!parsed.success) {
        return {
          advisory: params.deterministicFallback,
          providerUsed: 'fallback',
          executionMode: 'FALLBACK',
          fallbackUsed: true,
          errorMessage: `Invalid AI response schema: ${parsed.error.issues[0]?.message ?? 'validation failed'}`,
        };
      }

      return {
        advisory: parsed.data,
        providerUsed: adapter.name,
        executionMode: 'AI_ENHANCED',
        fallbackUsed: false,
        errorMessage: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown AI provider error';
      return {
        advisory: params.deterministicFallback,
        providerUsed: 'fallback',
        executionMode: 'FALLBACK',
        fallbackUsed: true,
        errorMessage: msg,
      };
    }
  },
};
