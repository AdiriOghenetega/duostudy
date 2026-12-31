import {
  findDuplicatePrompts,
  isCanonicalTopic,
  validateSingleQuestion,
  type CanonicalTopicId,
  type PromptEntry,
  type Question,
} from '@/domain';

export const MIN_PASTE_CHARS = 80;
export const MAX_PASTE_CHARS = 12_000;

export interface GenerateFromTextInput {
  readonly text: string;
  readonly count?: number;
  readonly preferredTopic?: CanonicalTopicId;
  readonly sourceUrl?: string;
  readonly existingPrompts?: readonly PromptEntry[];
}

export type GenerateFromTextResult =
  | {
      readonly ok: true;
      readonly drafts: readonly Question[];
      readonly skippedDuplicateCount: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export interface ImportDraftGenerator {
  generateDrafts(input: GenerateFromTextInput): Promise<GenerateFromTextResult>;
}

export interface CreateImportDraftGeneratorOptions {
  readonly apiUrl?: string;
  readonly fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
  readonly timeoutMs?: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildEndpointUrl(baseOrFullUrl: string): string {
  const trimmed = baseOrFullUrl.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/v1/generate-questions')) {
    return trimmed;
  }
  return `${trimmed}/v1/generate-questions`;
}

export function createImportDraftGenerator(
  options: CreateImportDraftGeneratorOptions = {}
): ImportDraftGenerator {
  const configuredUrl =
    options.apiUrl ?? process.env.EXPO_PUBLIC_IMPORT_API_URL ?? '';
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;

  return {
    async generateDrafts(
      input: GenerateFromTextInput
    ): Promise<GenerateFromTextResult> {
      const trimmedText = input.text.trim();
      if (trimmedText.length < MIN_PASTE_CHARS) {
        return {
          ok: false,
          error: `Paste at least ${MIN_PASTE_CHARS} characters of study notes.`,
        };
      }
      if (trimmedText.length > MAX_PASTE_CHARS) {
        return {
          ok: false,
          error: `Pasted text cannot exceed ${MAX_PASTE_CHARS.toLocaleString()} characters.`,
        };
      }

      const trimmedSourceUrl = input.sourceUrl?.trim();
      if (
        trimmedSourceUrl !== undefined &&
        trimmedSourceUrl.length > 0 &&
        !trimmedSourceUrl.startsWith('https://')
      ) {
        return {
          ok: false,
          error: 'Source URL must start with https:// when provided.',
        };
      }

      if (configuredUrl.trim().length === 0) {
        return {
          ok: false,
          error:
            'Draft import server URL is not configured (set EXPO_PUBLIC_IMPORT_API_URL). Study sessions continue working offline.',
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetchFn(buildEndpointUrl(configuredUrl), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text: trimmedText,
            count: input.count ?? 3,
            ...(input.preferredTopic !== undefined &&
            isCanonicalTopic(input.preferredTopic)
              ? { preferredTopic: input.preferredTopic }
              : {}),
            ...(trimmedSourceUrl !== undefined && trimmedSourceUrl.length > 0
              ? { sourceUrl: trimmedSourceUrl }
              : {}),
          }),
          signal: controller.signal,
        });
      } catch {
        return {
          ok: false,
          error:
            'Could not reach the draft generation service. Check your connection — your pasted notes are still saved above.',
        };
      } finally {
        clearTimeout(timer);
      }

      let parsedBody: unknown = null;
      try {
        parsedBody = (await response.json()) as unknown;
      } catch {
        parsedBody = null;
      }

      if (!response.ok) {
        const serverMsg =
          isPlainRecord(parsedBody) && typeof parsedBody.error === 'string'
            ? parsedBody.error
            : `Draft service returned HTTP ${response.status}.`;
        return { ok: false, error: serverMsg };
      }

      if (!isPlainRecord(parsedBody) || !Array.isArray(parsedBody.drafts)) {
        return {
          ok: false,
          error: 'Draft service returned an unexpected response format.',
        };
      }

      const seenIds = new Set<string>(
        (input.existingPrompts ?? []).map((p) => p.id)
      );
      const validCandidates: Question[] = [];

      for (let i = 0; i < parsedBody.drafts.length; i += 1) {
        const rawCandidate = parsedBody.drafts[i];
        const candidateWithFallbackId = isPlainRecord(rawCandidate)
          ? {
              ...rawCandidate,
              id:
                typeof rawCandidate.id === 'string' &&
                rawCandidate.id.trim().length > 0 &&
                !seenIds.has(rawCandidate.id)
                  ? rawCandidate.id
                  : `candidate-${Date.now()}-${i + 1}`,
            }
          : rawCandidate;

        const validated = validateSingleQuestion(
          candidateWithFallbackId,
          seenIds
        );
        if (validated.ok) {
          seenIds.add(validated.value.id);
          validCandidates.push(validated.value);
        }
      }

      if (validCandidates.length === 0) {
        return {
          ok: false,
          error:
            'No valid questions could be generated from those notes. Try pasting a more detailed excerpt.',
        };
      }

      const existingPrompts = input.existingPrompts ?? [];
      const duplicates = findDuplicatePrompts(
        validCandidates.map((q) => ({ id: q.id, prompt: q.prompt })),
        existingPrompts
      );
      const duplicateIds = new Set(duplicates.map((d) => d.candidateId));
      const uniqueDrafts = validCandidates.filter(
        (q) => !duplicateIds.has(q.id)
      );

      if (uniqueDrafts.length === 0) {
        return {
          ok: false,
          error:
            'All generated questions closely duplicated questions already in your bank.',
        };
      }

      return {
        ok: true,
        drafts: uniqueDrafts,
        skippedDuplicateCount: duplicateIds.size,
      };
    },
  };
}
