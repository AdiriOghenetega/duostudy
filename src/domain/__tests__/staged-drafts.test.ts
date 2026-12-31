import bundledQuestionsJson from '../../../assets/data/questions.json';
import fundamentalsBatchJson from '../../../content/drafts/01-fundamentals.json';
import type { PromptEntry } from '../duplicate-detector';
import { validateDraftBatch, validateQuestionBank } from '../validator';

const STAGED_BATCHES: readonly { readonly name: string; readonly data: unknown }[] = [
  { name: '01-fundamentals.json', data: fundamentalsBatchJson },
];

describe('staged curriculum draft batches in content/drafts/', () => {
  it('validates every staged draft batch against validator rules, https sourceUrl, and cross-bank duplicates while keeping unapproved batches out of questions.json', () => {
    const bankResult = validateQuestionBank(bundledQuestionsJson);
    expect(bankResult.ok).toBe(true);
    if (!bankResult.ok) {
      throw new Error(JSON.stringify(bankResult.errors));
    }

    const bankIds = new Set(bankResult.value.questions.map((q) => q.id));
    const corpus: PromptEntry[] = bankResult.value.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
    }));

    for (const batchEntry of STAGED_BATCHES) {
      const result = validateDraftBatch(batchEntry.data, {
        existingQuestions: corpus,
      });

      if (!result.ok) {
        throw new Error(
          `Draft batch ${batchEntry.name} failed validation: ${JSON.stringify(result.errors)}`
        );
      }

      expect(result.value.questions).toHaveLength(20);
      for (const draftQ of result.value.questions) {
        if (result.value.status === 'draft') {
          expect(bankIds.has(draftQ.id)).toBe(false);
        }
        corpus.push({ id: draftQ.id, prompt: draftQ.prompt });
      }
    }
  });
});
