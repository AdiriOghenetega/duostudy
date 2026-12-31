import type { QuestionId } from './types';

const STOP_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'do',
  'does',
  'for',
  'from',
  'how',
  'in',
  'into',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'pattern',
  'should',
  'that',
  'the',
  'to',
  'what',
  'when',
  'which',
  'why',
  'with',
  'would',
  'you',
]);

export const DEFAULT_DUPLICATE_SIMILARITY_THRESHOLD = 0.72;

export function tokenizePrompt(prompt: string): readonly string[] {
  const cleaned = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim();

  if (cleaned.length === 0) {
    return [];
  }

  return cleaned
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token));
}

export function normalizePromptForComparison(prompt: string): string {
  return tokenizePrompt(prompt).join(' ');
}

export function computePromptSimilarity(promptA: string, promptB: string): number {
  const normA = normalizePromptForComparison(promptA);
  const normB = normalizePromptForComparison(promptB);

  if (normA.length === 0 || normB.length === 0) {
    return 0;
  }
  if (normA === normB) {
    return 1;
  }

  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }

  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface PromptEntry {
  readonly id: QuestionId;
  readonly prompt: string;
}

export interface DuplicatePromptMatch {
  readonly candidateId: QuestionId;
  readonly matchedId: QuestionId;
  readonly similarity: number;
}

/**
 * Checks `candidates` for exact or near-duplicate prompts against both `existing`
 * and earlier items within `candidates` itself.
 */
export function findDuplicatePrompts(
  candidates: readonly PromptEntry[],
  existing: readonly PromptEntry[],
  threshold: number = DEFAULT_DUPLICATE_SIMILARITY_THRESHOLD
): readonly DuplicatePromptMatch[] {
  const matches: DuplicatePromptMatch[] = [];
  const corpus: PromptEntry[] = [...existing];

  for (const candidate of candidates) {
    let bestMatch: DuplicatePromptMatch | null = null;

    for (const prior of corpus) {
      if (prior.id === candidate.id && existing.every((e) => e.id !== candidate.id)) {
        continue;
      }
      const similarity = computePromptSimilarity(candidate.prompt, prior.prompt);
      if (
        similarity >= threshold &&
        (bestMatch === null || similarity > bestMatch.similarity)
      ) {
        bestMatch = {
          candidateId: candidate.id,
          matchedId: prior.id,
          similarity,
        };
      }
    }

    if (bestMatch !== null) {
      matches.push(bestMatch);
    }
    corpus.push(candidate);
  }

  return matches;
}
