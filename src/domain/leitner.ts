import { addCalendarDays } from './clock';
import type { LeitnerBox, LocalDateString, QuestionId, QuestionProgress } from './types';

/**
 * Leitner box day intervals indexed by box 0..5:
 * Box 0 = failed (due same day, 0 days)
 * Boxes 1..5 = 1, 3, 7, 14, 30 days.
 */
export const LEITNER_INTERVAL_DAYS: readonly [0, 1, 3, 7, 14, 30] = [0, 1, 3, 7, 14, 30];

export const OPEN_PASS_THRESHOLD = 0.7;

export function isOpenAnswerPassing(checkedCount: number, totalChecklistCount: number): boolean {
  if (totalChecklistCount <= 0 || checkedCount < 0) {
    return false;
  }
  return checkedCount / totalChecklistCount >= OPEN_PASS_THRESHOLD;
}

function advanceBox(currentBox: LeitnerBox | undefined): LeitnerBox {
  if (currentBox === undefined || currentBox === 0) {
    return 1;
  }
  if (currentBox === 1) return 2;
  if (currentBox === 2) return 3;
  if (currentBox === 3) return 4;
  return 5;
}

export interface RecordQuestionAttemptParams {
  readonly questionId: QuestionId;
  readonly previous?: QuestionProgress;
  readonly passed: boolean;
  readonly isRetryInSession?: boolean;
  readonly today: LocalDateString;
  readonly openAnswer?: string;
}

/**
 * Computes updated Leitner progress for a single graded attempt:
 * - Wrong answer -> Box 0, due again today.
 * - In-session retry pass -> clears the session queue while remaining Box 0 (due today)
 *   so same-day failure reinforcement stays intact until passed on first try in a later session.
 * - First-try pass -> advances along Boxes 1..5 (1, 3, 7, 14, then 30 days).
 */
export function recordQuestionAttempt(params: RecordQuestionAttemptParams): QuestionProgress {
  const { questionId, previous, passed, isRetryInSession = false, today, openAnswer } = params;
  const attempts = (previous?.attempts ?? 0) + 1;
  const savedOpenAnswer = openAnswer ?? previous?.lastOpenAnswer;

  if (!passed) {
    return {
      questionId,
      box: 0,
      dueDate: today,
      lastReviewedDate: today,
      attempts,
      failures: (previous?.failures ?? 0) + 1,
      ...(savedOpenAnswer !== undefined ? { lastOpenAnswer: savedOpenAnswer } : {}),
    };
  }

  if (isRetryInSession) {
    return {
      questionId,
      box: 0,
      dueDate: today,
      lastReviewedDate: today,
      attempts,
      failures: previous?.failures ?? 1,
      ...(savedOpenAnswer !== undefined ? { lastOpenAnswer: savedOpenAnswer } : {}),
    };
  }

  const nextBox = advanceBox(previous?.box);
  const intervalDays = LEITNER_INTERVAL_DAYS[nextBox];

  return {
    questionId,
    box: nextBox,
    dueDate: addCalendarDays(today, intervalDays),
    lastReviewedDate: today,
    attempts,
    failures: previous?.failures ?? 0,
    ...(savedOpenAnswer !== undefined ? { lastOpenAnswer: savedOpenAnswer } : {}),
  };
}

export interface SessionQueueState {
  readonly totalInitialCount: number;
  readonly pendingIds: readonly QuestionId[];
  readonly failedInSessionIds: readonly QuestionId[];
  readonly completedIds: readonly QuestionId[];
  readonly passedFirstTryIds: readonly QuestionId[];
  readonly currentQuestionId: QuestionId | null;
  readonly isCurrentRetry: boolean;
  readonly isComplete: boolean;
}

function buildQueueSnapshot(
  totalInitialCount: number,
  pendingIds: readonly QuestionId[],
  failedInSessionIds: readonly QuestionId[],
  completedIds: readonly QuestionId[],
  passedFirstTryIds: readonly QuestionId[]
): SessionQueueState {
  const currentQuestionId = pendingIds[0] ?? null;
  return {
    totalInitialCount,
    pendingIds,
    failedInSessionIds,
    completedIds,
    passedFirstTryIds,
    currentQuestionId,
    isCurrentRetry: currentQuestionId !== null && failedInSessionIds.includes(currentQuestionId),
    isComplete: currentQuestionId === null,
  };
}

export function createSessionQueue(questionIds: readonly QuestionId[]): SessionQueueState {
  const uniqueIds = Array.from(new Set(questionIds));
  return buildQueueSnapshot(uniqueIds.length, uniqueIds, [], [], []);
}

export function answerCurrentSessionQuestion(
  queue: SessionQueueState,
  outcome: { readonly passed: boolean }
): SessionQueueState {
  const currentId = queue.currentQuestionId;
  if (currentId === null) {
    return queue;
  }

  const remaining = queue.pendingIds.slice(1);
  const hadFailedEarlier = queue.failedInSessionIds.includes(currentId);

  if (!outcome.passed) {
    const nextFailed = hadFailedEarlier
      ? queue.failedInSessionIds
      : [...queue.failedInSessionIds, currentId];
    return buildQueueSnapshot(
      queue.totalInitialCount,
      [...remaining, currentId],
      nextFailed,
      queue.completedIds,
      queue.passedFirstTryIds
    );
  }

  const nextCompleted = queue.completedIds.includes(currentId)
    ? queue.completedIds
    : [...queue.completedIds, currentId];
  const nextPassedFirstTry = hadFailedEarlier
    ? queue.passedFirstTryIds
    : [...queue.passedFirstTryIds, currentId];

  return buildQueueSnapshot(
    queue.totalInitialCount,
    remaining,
    queue.failedInSessionIds,
    nextCompleted,
    nextPassedFirstTry
  );
}
