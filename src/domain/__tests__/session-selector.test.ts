import { selectSessionQuestions } from '../session-selector';
import type { LocalDateString, Question, QuestionProgress } from '../types';

function makeMcq(id: string, topic: string): Question {
  return {
    id,
    type: 'mcq',
    topic,
    difficulty: 1,
    prompt: `Prompt ${id}`,
    options: ['A', 'B'],
    answerIndex: 0,
    hint: 'Hint',
    explanation: 'Explanation',
  };
}

describe('selectSessionQuestions', () => {
  const today: LocalDateString = '2026-12-31';

  it('returns an empty array for an empty question bank or non-positive limit', () => {
    expect(
      selectSessionQuestions({
        questions: [],
        progressById: {},
        today,
        limit: 5,
      })
    ).toEqual([]);

    expect(
      selectSessionQuestions({
        questions: [makeMcq('q1', 'caching')],
        progressById: {},
        today,
        limit: 0,
      })
    ).toEqual([]);
  });

  it('prioritizes due failures first, then due reviews, then new questions, while excluding future-due items', () => {
    const bank: readonly Question[] = [
      makeMcq('new-1', 'fundamentals'),
      makeMcq('future-1', 'caching'),
      makeMcq('review-due', 'databases'),
      makeMcq('failed-due', 'messaging'),
      makeMcq('new-2', 'security'),
    ];

    const progressById: Record<string, QuestionProgress> = {
      'future-1': {
        questionId: 'future-1',
        box: 2,
        dueDate: '2027-01-03',
        lastReviewedDate: '2026-12-31',
        attempts: 2,
        failures: 0,
      },
      'review-due': {
        questionId: 'review-due',
        box: 1,
        dueDate: '2026-12-31',
        lastReviewedDate: '2026-12-30',
        attempts: 1,
        failures: 0,
      },
      'failed-due': {
        questionId: 'failed-due',
        box: 0,
        dueDate: '2026-12-31',
        lastReviewedDate: '2026-12-31',
        attempts: 1,
        failures: 1,
      },
    };

    const selected = selectSessionQuestions({
      questions: bank,
      progressById,
      today,
      limit: 10,
    });

    expect(selected.map((q) => q.id)).toEqual([
      'failed-due',
      'review-due',
      'new-1',
      'new-2',
    ]);
  });

  it('mixes topics so consecutive questions come from different topics whenever possible', () => {
    const bank: readonly Question[] = [
      makeMcq('f1', 'fundamentals'),
      makeMcq('f2', 'fundamentals'),
      makeMcq('f3', 'fundamentals'),
      makeMcq('c1', 'caching'),
      makeMcq('c2', 'caching'),
      makeMcq('d1', 'databases'),
    ];

    const selected = selectSessionQuestions({
      questions: bank,
      progressById: {},
      today,
      limit: 6,
    });

    expect(selected).toHaveLength(6);
    // First three should cover all 3 distinct topics rather than 3 'fundamentals' in a row
    const firstThreeTopics = new Set(selected.slice(0, 3).map((q) => q.topic));
    expect(firstThreeTopics.size).toBe(3);
  });

  it('handles a goal larger than the bank without duplicates', () => {
    const bank: readonly Question[] = [
      makeMcq('q1', 'fundamentals'),
      makeMcq('q2', 'caching'),
      makeMcq('q3', 'databases'),
    ];

    const selected = selectSessionQuestions({
      questions: bank,
      progressById: {},
      today,
      limit: 25,
    });

    expect(selected.map((q) => q.id)).toEqual(['q1', 'q2', 'q3']);
  });

  it('filters by selectedTopics and supports failed-only review mode', () => {
    const bank: readonly Question[] = [
      makeMcq('q1', 'caching'),
      makeMcq('q2', 'databases'),
      makeMcq('q3', 'caching'),
    ];

    const progressById: Record<string, QuestionProgress> = {
      q1: {
        questionId: 'q1',
        box: 0,
        dueDate: today,
        lastReviewedDate: today,
        attempts: 1,
        failures: 1,
      },
      q2: {
        questionId: 'q2',
        box: 0,
        dueDate: today,
        lastReviewedDate: today,
        attempts: 1,
        failures: 1,
      },
    };

    const topicFiltered = selectSessionQuestions({
      questions: bank,
      progressById,
      today,
      limit: 5,
      selectedTopics: ['caching'],
    });
    expect(topicFiltered.map((q) => q.id)).toEqual(['q1', 'q3']);

    const failedOnly = selectSessionQuestions({
      questions: bank,
      progressById,
      today,
      limit: 5,
      mode: 'failed',
    });
    expect(failedOnly.map((q) => q.id)).toEqual(['q1', 'q2']);
  });
});
