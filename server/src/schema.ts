export const WORKER_CANONICAL_TOPICS = [
  'fundamentals',
  'networking-and-dns',
  'load-balancing',
  'caching',
  'cdn',
  'databases',
  'replication',
  'partitioning',
  'consistency-and-consensus',
  'messaging',
  'api-design',
  'reliability',
  'observability',
  'security',
  'search',
  'storage',
  'mobile-system-design',
  'case-studies',
] as const;

export type WorkerCanonicalTopic = (typeof WORKER_CANONICAL_TOPICS)[number];

const TOPIC_SET: ReadonlySet<string> = new Set(WORKER_CANONICAL_TOPICS);

export const MIN_IMPORT_TEXT_CHARS = 80;
export const MAX_IMPORT_TEXT_CHARS = 12_000;
export const MAX_REQUEST_BYTES = 24_576;
export const MIN_GENERATE_COUNT = 1;
export const MAX_GENERATE_COUNT = 5;
export const DEFAULT_GENERATE_COUNT = 3;

export interface GenerateQuestionsRequest {
  readonly text: string;
  readonly count: number;
  readonly preferredTopic?: WorkerCanonicalTopic;
  readonly sourceUrl?: string;
}

export interface GeneratedMcqDraft {
  readonly id: string;
  readonly type: 'mcq';
  readonly topic: WorkerCanonicalTopic;
  readonly difficulty: 1 | 2 | 3;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly answerIndex: number;
  readonly hint: string;
  readonly explanation: string;
  readonly sourceUrl?: string;
}

export interface GeneratedOpenDraft {
  readonly id: string;
  readonly type: 'open';
  readonly topic: WorkerCanonicalTopic;
  readonly difficulty: 1 | 2 | 3;
  readonly prompt: string;
  readonly checklist: readonly string[];
  readonly hint: string;
  readonly explanation: string;
  readonly sourceUrl?: string;
}

export type GeneratedQuestionDraft = GeneratedMcqDraft | GeneratedOpenDraft;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isWorkerTopic(value: unknown): value is WorkerCanonicalTopic {
  return typeof value === 'string' && TOPIC_SET.has(value);
}

export type RequestParseResult =
  | { readonly ok: true; readonly value: GenerateQuestionsRequest }
  | { readonly ok: false; readonly error: string };

export function parseAndSanitizeGenerateRequest(
  rawBody: unknown
): RequestParseResult {
  if (!isPlainObject(rawBody)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const rawText = rawBody.text;
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'text must be a string.' };
  }

  const trimmedText = rawText.trim();
  if (trimmedText.length < MIN_IMPORT_TEXT_CHARS) {
    return {
      ok: false,
      error: `Pasted text must be at least ${MIN_IMPORT_TEXT_CHARS} characters.`,
    };
  }
  if (trimmedText.length > MAX_IMPORT_TEXT_CHARS) {
    return {
      ok: false,
      error: `Pasted text must not exceed ${MAX_IMPORT_TEXT_CHARS} characters.`,
    };
  }

  const rawCount = rawBody.count;
  const count =
    rawCount === undefined ? DEFAULT_GENERATE_COUNT : Number(rawCount);
  if (
    !Number.isInteger(count) ||
    count < MIN_GENERATE_COUNT ||
    count > MAX_GENERATE_COUNT
  ) {
    return {
      ok: false,
      error: `count must be an integer between ${MIN_GENERATE_COUNT} and ${MAX_GENERATE_COUNT}.`,
    };
  }

  const rawTopic = rawBody.preferredTopic;
  let preferredTopic: WorkerCanonicalTopic | undefined;
  if (rawTopic !== undefined && rawTopic !== null && rawTopic !== '') {
    if (!isWorkerTopic(rawTopic)) {
      return {
        ok: false,
        error: 'preferredTopic must be one of the 18 canonical system design topics.',
      };
    }
    preferredTopic = rawTopic;
  }

  const rawSourceUrl = rawBody.sourceUrl;
  let sourceUrl: string | undefined;
  if (rawSourceUrl !== undefined && rawSourceUrl !== null && rawSourceUrl !== '') {
    if (
      typeof rawSourceUrl !== 'string' ||
      !rawSourceUrl.trim().startsWith('https://')
    ) {
      return {
        ok: false,
        error: 'sourceUrl must start with https:// when provided.',
      };
    }
    sourceUrl = rawSourceUrl.trim();
  }

  return {
    ok: true,
    value: {
      text: trimmedText,
      count,
      ...(preferredTopic !== undefined ? { preferredTopic } : {}),
      ...(sourceUrl !== undefined ? { sourceUrl } : {}),
    },
  };
}

export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['mcq', 'open'] },
          topic: { type: 'STRING', enum: [...WORKER_CANONICAL_TOPICS] },
          difficulty: { type: 'INTEGER' },
          prompt: { type: 'STRING' },
          hint: { type: 'STRING' },
          explanation: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          answerIndex: { type: 'INTEGER' },
          checklist: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['type', 'topic', 'difficulty', 'prompt', 'hint', 'explanation'],
      },
    },
  },
  required: ['questions'],
} as const;

export function sanitizeGeneratedCandidates(
  rawModelJson: unknown,
  options: {
    readonly userSourceUrl?: string;
    readonly forcedTopic?: WorkerCanonicalTopic;
    readonly idSeed?: string;
    readonly maxCount?: number;
  } = {}
): readonly GeneratedQuestionDraft[] {
  const list = isPlainObject(rawModelJson) && Array.isArray(rawModelJson.questions)
    ? rawModelJson.questions
    : Array.isArray(rawModelJson)
      ? rawModelJson
      : [];

  const seed = options.idSeed ?? String(Date.now());
  const maxCount = options.maxCount ?? MAX_GENERATE_COUNT;
  const sanitized: GeneratedQuestionDraft[] = [];

  for (let i = 0; i < list.length && sanitized.length < maxCount; i += 1) {
    const item = list[i];
    if (!isPlainObject(item)) continue;

    const type = item.type;
    const resolvedTopic =
      options.forcedTopic ??
      (isWorkerTopic(item.topic) ? item.topic : 'fundamentals');
    const rawDifficulty = item.difficulty;
    const difficulty: 1 | 2 | 3 =
      rawDifficulty === 1 || rawDifficulty === 2 || rawDifficulty === 3
        ? rawDifficulty
        : 2;

    if (
      !isNonEmptyString(item.prompt) ||
      !isNonEmptyString(item.hint) ||
      !isNonEmptyString(item.explanation)
    ) {
      continue;
    }

    const id = `import-draft-${seed}-${sanitized.length + 1}`;
    // Never propagate LLM-invented URLs; only attach a sourceUrl explicitly supplied by the user.
    const sourceUrlField =
      options.userSourceUrl !== undefined
        ? { sourceUrl: options.userSourceUrl }
        : {};

    if (type === 'mcq') {
      if (!Array.isArray(item.options)) continue;
      const cleanOptions = item.options
        .filter((opt): opt is string => isNonEmptyString(opt))
        .map((opt) => opt.trim())
        .slice(0, 6);
      const answerIndex = item.answerIndex;
      if (
        cleanOptions.length < 2 ||
        typeof answerIndex !== 'number' ||
        !Number.isInteger(answerIndex) ||
        answerIndex < 0 ||
        answerIndex >= cleanOptions.length
      ) {
        continue;
      }

      sanitized.push({
        id,
        type: 'mcq',
        topic: resolvedTopic,
        difficulty,
        prompt: item.prompt.trim(),
        options: cleanOptions,
        answerIndex,
        hint: item.hint.trim(),
        explanation: item.explanation.trim(),
        ...sourceUrlField,
      });
    } else if (type === 'open') {
      if (!Array.isArray(item.checklist)) continue;
      const cleanChecklist = item.checklist
        .filter((c): c is string => isNonEmptyString(c))
        .map((c) => c.trim())
        .slice(0, 8);
      if (cleanChecklist.length < 1) {
        continue;
      }

      sanitized.push({
        id,
        type: 'open',
        topic: resolvedTopic,
        difficulty,
        prompt: item.prompt.trim(),
        checklist: cleanChecklist,
        hint: item.hint.trim(),
        explanation: item.explanation.trim(),
        ...sourceUrlField,
      });
    }
  }

  return sanitized;
}
