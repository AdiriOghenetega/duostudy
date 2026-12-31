import {
  answerCurrentSessionQuestion,
  createSessionQueue,
  isOpenAnswerPassing,
  LEITNER_INTERVAL_DAYS,
  recordQuestionAttempt,
} from '../leitner';
import type { LocalDateString, QuestionProgress } from '../types';

describe('Leitner scheduling and in-session retry queue', () => {
  const today: LocalDateString = '2026-12-31';

  it('exposes Leitner box intervals of 0, 1, 3, 7, 14, and 30 days', () => {
    expect(LEITNER_INTERVAL_DAYS).toEqual([0, 1, 3, 7, 14, 30]);
  });

  it('advances correct first-try answers through boxes 1, 3, 7, 14, then 30 days (capped at box 5)', () => {
    let progress: QuestionProgress | undefined;

    // 1st correct -> Box 1 (+1 day: 2027-01-01)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2026-12-31',
    });
    expect(progress.box).toBe(1);
    expect(progress.dueDate).toBe('2027-01-01');
    expect(progress.attempts).toBe(1);
    expect(progress.failures).toBe(0);

    // 2nd correct -> Box 2 (+3 days: 2027-01-04)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2027-01-01',
    });
    expect(progress.box).toBe(2);
    expect(progress.dueDate).toBe('2027-01-04');

    // 3rd correct -> Box 3 (+7 days: 2027-01-11)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2027-01-04',
    });
    expect(progress.box).toBe(3);
    expect(progress.dueDate).toBe('2027-01-11');

    // 4th correct -> Box 4 (+14 days: 2027-01-25)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2027-01-11',
    });
    expect(progress.box).toBe(4);
    expect(progress.dueDate).toBe('2027-01-25');

    // 5th correct -> Box 5 (+30 days: 2027-02-24)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2027-01-25',
    });
    expect(progress.box).toBe(5);
    expect(progress.dueDate).toBe('2027-02-24');

    // 6th correct -> stays Box 5 (+30 days: 2027-03-26)
    progress = recordQuestionAttempt({
      questionId: 'mcq-001',
      previous: progress,
      passed: true,
      today: '2027-02-24',
    });
    expect(progress.box).toBe(5);
    expect(progress.dueDate).toBe('2027-03-26');
  });

  it('resets a wrong answer to box 0 due again that same day and keeps box 0 on same-session retry pass', () => {
    const existing: QuestionProgress = {
      questionId: 'mcq-010',
      box: 4,
      dueDate: today,
      lastReviewedDate: '2026-12-17',
      attempts: 4,
      failures: 0,
    };

    const afterFailure = recordQuestionAttempt({
      questionId: 'mcq-010',
      previous: existing,
      passed: false,
      today,
    });

    expect(afterFailure.box).toBe(0);
    expect(afterFailure.dueDate).toBe(today);
    expect(afterFailure.attempts).toBe(5);
    expect(afterFailure.failures).toBe(1);

    const afterInSessionRetryPass = recordQuestionAttempt({
      questionId: 'mcq-010',
      previous: afterFailure,
      passed: true,
      isRetryInSession: true,
      today,
    });

    expect(afterInSessionRetryPass.box).toBe(0);
    expect(afterInSessionRetryPass.dueDate).toBe(today);
    expect(afterInSessionRetryPass.attempts).toBe(6);
    expect(afterInSessionRetryPass.failures).toBe(1);

    // Passing on the first try of a subsequent session moves it from Box 0 to Box 1 (+1 day)
    const afterLaterReviewPass = recordQuestionAttempt({
      questionId: 'mcq-010',
      previous: afterInSessionRetryPass,
      passed: true,
      isRetryInSession: false,
      today,
    });

    expect(afterLaterReviewPass.box).toBe(1);
    expect(afterLaterReviewPass.dueDate).toBe('2027-01-01');
  });

  it('returns wrong answers later in the same session queue until cleared', () => {
    let queue = createSessionQueue(['q1', 'q2', 'q3']);
    expect(queue.currentQuestionId).toBe('q1');

    // q1 wrong -> pushed to back after q2, q3
    queue = answerCurrentSessionQuestion(queue, { passed: false });
    expect(queue.currentQuestionId).toBe('q2');
    expect(queue.pendingIds).toEqual(['q2', 'q3', 'q1']);
    expect(queue.failedInSessionIds).toEqual(['q1']);
    expect(queue.completedIds).toEqual([]);

    // q2 right on first try
    queue = answerCurrentSessionQuestion(queue, { passed: true });
    expect(queue.currentQuestionId).toBe('q3');
    expect(queue.passedFirstTryIds).toEqual(['q2']);
    expect(queue.completedIds).toEqual(['q2']);

    // q3 right on first try
    queue = answerCurrentSessionQuestion(queue, { passed: true });
    expect(queue.currentQuestionId).toBe('q1');
    expect(queue.isCurrentRetry).toBe(true);

    // q1 wrong again -> stays at end until passed
    queue = answerCurrentSessionQuestion(queue, { passed: false });
    expect(queue.currentQuestionId).toBe('q1');
    expect(queue.failedInSessionIds).toEqual(['q1']);

    // q1 passed on retry -> session finished
    queue = answerCurrentSessionQuestion(queue, { passed: true });
    expect(queue.currentQuestionId).toBeNull();
    expect(queue.isComplete).toBe(true);
    expect(queue.completedIds).toEqual(['q2', 'q3', 'q1']);
    expect(queue.passedFirstTryIds).toEqual(['q2', 'q3']);
  });

  it('grades open question checklist at the 70% threshold', () => {
    expect(isOpenAnswerPassing(3, 5)).toBe(false); // 60%
    expect(isOpenAnswerPassing(4, 5)).toBe(true); // 80%
    expect(isOpenAnswerPassing(7, 10)).toBe(true); // 70%
    expect(isOpenAnswerPassing(0, 0)).toBe(false);
  });
});
