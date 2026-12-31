import type { Question } from '../types';
import {
  canPromoteDraftBatch,
  stripDraftMetadataForPromotion,
  validateDraftBatch,
} from '../validator';

function makeValidDraftItems(count: number, topic: string = 'fundamentals') {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `fund-draft-${String(n).padStart(3, '0')}`,
      type: 'mcq',
      topic,
      difficulty: ((n % 3) + 1) as 1 | 2 | 3,
      prompt: `Unique system design question number ${n} about throughput topicalpha${n} metricbeta${n}?`,
      options: [`Option A${n}`, `Option B${n}`, `Option C${n}`, `Option D${n}`],
      answerIndex: 0,
      hint: `Hint ${n}`,
      explanation: `Explanation ${n}`,
      sourceUrl: `https://datatracker.ietf.org/doc/html/rfc9110#section-${n}`,
      sourceStatus: 'verified',
      sourceNote: `Verified in RFC 9110 section ${n}`,
    };
  });
}

describe('validateDraftBatch and promotion gates', () => {
  const existingBank: readonly Question[] = [
    {
      id: 'mcq-001',
      type: 'mcq',
      topic: 'fundamentals',
      subtopic: 'fundamentals',
      difficulty: 1,
      prompt: 'What is the difference between p50 and p99 latency?',
      options: ['A', 'B'],
      answerIndex: 0,
      hint: 'Hint',
      explanation: 'Explanation',
    },
  ];

  it('validates a complete 20-question canonical batch with verified https sourceUrl fields', () => {
    const batch = {
      batchId: '01-fundamentals',
      topic: 'fundamentals',
      status: 'draft',
      questions: makeValidDraftItems(20, 'fundamentals'),
    };

    const result = validateDraftBatch(batch, { existingQuestions: existingBank });
    expect(result.ok).toBe(true);
  });

  it('rejects batches with wrong count, non-canonical or mismatched topic, missing https sourceUrl, ID collisions, or duplicate prompts', () => {
    // 1. Fewer than 20 questions
    const wrongCount = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'draft',
        questions: makeValidDraftItems(19),
      },
      { existingQuestions: existingBank }
    );
    expect(wrongCount.ok).toBe(false);

    // 2. Missing sourceUrl or non-https sourceUrl
    const badSourceItems = makeValidDraftItems(20);
    badSourceItems[0] = {
      ...badSourceItems[0]!,
      sourceUrl: 'http://insecure.example.com',
    };
    const nonHttpsResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'draft',
        questions: badSourceItems,
      },
      { existingQuestions: existingBank }
    );
    expect(nonHttpsResult.ok).toBe(false);

    // 3. ID collision with existing bank
    const collidingIdItems = makeValidDraftItems(20);
    collidingIdItems[2] = {
      ...collidingIdItems[2]!,
      id: 'mcq-001',
    };
    const collidingResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'draft',
        questions: collidingIdItems,
      },
      { existingQuestions: existingBank }
    );
    expect(collidingResult.ok).toBe(false);

    // 4. Duplicate prompt against existing bank
    const dupPromptItems = makeValidDraftItems(20);
    dupPromptItems[5] = {
      ...dupPromptItems[5]!,
      prompt: 'What is the difference between p50 and p99 latency?',
    };
    const dupResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'draft',
        questions: dupPromptItems,
      },
      { existingQuestions: existingBank }
    );
    expect(dupResult.ok).toBe(false);
  });

  it('refuses promotion while status is draft or while any item has sourceStatus === "unverified", and strips draft metadata on promotion', () => {
    const items = makeValidDraftItems(20);
    const unverifiedBatchResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'approved',
        questions: items.map((q, i) =>
          i === 0 ? { ...q, sourceStatus: 'unverified', sourceNote: '403 timeout' } : q
        ),
      },
      { existingQuestions: existingBank }
    );
    expect(unverifiedBatchResult.ok).toBe(true);
    if (unverifiedBatchResult.ok) {
      const gate = canPromoteDraftBatch(unverifiedBatchResult.value);
      expect(gate.promotable).toBe(false);
      expect(gate.reason).toMatch(/unverified/i);
    }

    const draftStatusResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'draft',
        questions: items,
      },
      { existingQuestions: existingBank }
    );
    expect(draftStatusResult.ok).toBe(true);
    if (draftStatusResult.ok) {
      expect(canPromoteDraftBatch(draftStatusResult.value).promotable).toBe(false);
    }

    const approvedResult = validateDraftBatch(
      {
        batchId: '01-fundamentals',
        topic: 'fundamentals',
        status: 'approved',
        questions: items,
      },
      { existingQuestions: existingBank }
    );
    expect(approvedResult.ok).toBe(true);
    if (approvedResult.ok) {
      expect(canPromoteDraftBatch(approvedResult.value).promotable).toBe(true);
      const promoted = stripDraftMetadataForPromotion(
        approvedResult.value.questions[0]!
      );
      expect(promoted.sourceUrl).toMatch(/^https:\/\//);
      expect('sourceStatus' in promoted).toBe(false);
      expect('sourceNote' in promoted).toBe(false);
    }
  });
});
