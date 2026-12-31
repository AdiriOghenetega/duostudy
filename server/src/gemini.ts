import {
  GEMINI_RESPONSE_SCHEMA,
  sanitizeGeneratedCandidates,
  type GeneratedQuestionDraft,
  type GenerateQuestionsRequest,
} from './schema';

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export interface CallGeminiOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly request: GenerateQuestionsRequest;
  readonly fetchFn?: FetchLike;
  readonly timeoutMs?: number;
  readonly idSeed?: string;
}

function buildSystemInstruction(req: GenerateQuestionsRequest): string {
  const topicDirective =
    req.preferredTopic !== undefined
      ? `Assign every question to the topic "${req.preferredTopic}".`
      : 'Classify each question into the single best-matching canonical system design topic from the schema enum.';

  return [
    'You generate concise, technically accurate system design study questions strictly grounded in the user-supplied text.',
    `Generate exactly ${req.count} distinct questions (mix multiple-choice "mcq" with 4 options and scenario/trade-off "open" questions with a 4-5 item self-grading checklist when appropriate).`,
    topicDirective,
    'Keep prompts, options, hints, checklist items, and explanations concise, concrete, and faithful to the source text. Do not invent facts outside the provided text.',
  ].join(' ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractGeminiJsonText(payload: unknown): string | null {
  if (!isPlainObject(payload) || !Array.isArray(payload.candidates)) {
    return null;
  }
  const firstCandidate = payload.candidates[0];
  if (!isPlainObject(firstCandidate) || !isPlainObject(firstCandidate.content)) {
    return null;
  }
  const parts = firstCandidate.content.parts;
  if (!Array.isArray(parts)) {
    return null;
  }
  for (const part of parts) {
    if (isPlainObject(part) && typeof part.text === 'string' && part.text.trim().length > 0) {
      return part.text;
    }
  }
  return null;
}

export async function generateDraftsWithGemini(
  options: CallGeminiOptions
): Promise<readonly GeneratedQuestionDraft[]> {
  const {
    apiKey,
    model = 'gemini-2.5-flash',
    request,
    fetchFn = fetch,
    timeoutMs = 25_000,
    idSeed,
  } = options;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Pass API key in header rather than URL query string so error/access URLs never log secrets
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(request) }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: request.text }],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (!upstreamResponse.ok) {
    throw new Error(
      `Upstream LLM generation failed with HTTP ${upstreamResponse.status}.`
    );
  }

  const rawPayload = (await upstreamResponse.json()) as unknown;
  const jsonText = extractGeminiJsonText(rawPayload);
  if (jsonText === null) {
    throw new Error('Upstream LLM returned no structured content.');
  }

  let parsedModelJson: unknown;
  try {
    parsedModelJson = JSON.parse(jsonText) as unknown;
  } catch {
    throw new Error('Upstream LLM returned invalid JSON.');
  }

  const drafts = sanitizeGeneratedCandidates(parsedModelJson, {
    userSourceUrl: request.sourceUrl,
    forcedTopic: request.preferredTopic,
    maxCount: request.count,
    idSeed,
  });

  if (drafts.length === 0) {
    throw new Error('No valid study questions could be extracted from the text.');
  }

  return drafts;
}
