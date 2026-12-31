import { useCallback, useMemo, useState } from 'react';

import {
  answerCurrentSessionQuestion,
  createSessionQueue,
  type DailyGoalStatus,
  type Question,
  type QuestionId,
  type SessionMode,
  type SessionQueueState,
  type SessionSummary,
} from '@/domain';

import { useStudy } from './study-context';

interface PendingSubmission {
  readonly passed: boolean;
  readonly goalStatus: DailyGoalStatus;
}

export interface ActiveQuizSession {
  readonly isInitialized: boolean;
  readonly queue: SessionQueueState;
  readonly currentQuestion: Question | null;
  readonly attemptKey: string;
  readonly hasUnsavedOpenDraft: boolean;
  readonly setHasUnsavedOpenDraft: (dirty: boolean) => void;
  readonly submitAttempt: (input: {
    readonly passed: boolean;
    readonly openAnswer?: string;
  }) => Promise<void>;
  readonly advanceToNext: () => SessionSummary | null;
}

export function useQuizSession(mode: SessionMode): ActiveQuizSession {
  const {
    status,
    eligibleDailyQuestions,
    failedQuestions,
    dailyGoalStatus,
    recordAttempt,
    setLastSessionSummary,
  } = useStudy();

  const [sessionQuestions, setSessionQuestions] = useState<readonly Question[] | null>(
    null
  );
  const [queue, setQueue] = useState<SessionQueueState>(() => createSessionQueue([]));
  const [attemptCounter, setAttemptCounter] = useState(0);
  const [hasUnsavedOpenDraft, setHasUnsavedOpenDraft] = useState(false);
  const [pendingSubmission, setPendingSubmission] =
    useState<PendingSubmission | null>(null);

  if (status === 'ready' && sessionQuestions === null) {
    const picked = mode === 'failed' ? failedQuestions : eligibleDailyQuestions;
    setSessionQuestions(picked);
    setQueue(createSessionQueue(picked.map((q) => q.id)));
  }

  const questionMap = useMemo(() => {
    const map = new Map<QuestionId, Question>();
    for (const q of sessionQuestions ?? []) {
      map.set(q.id, q);
    }
    return map;
  }, [sessionQuestions]);

  const currentQuestion =
    queue.currentQuestionId !== null
      ? (questionMap.get(queue.currentQuestionId) ?? null)
      : null;

  const submitAttempt = useCallback(
    async (input: {
      readonly passed: boolean;
      readonly openAnswer?: string;
    }): Promise<void> => {
      if (queue.currentQuestionId === null) {
        return;
      }

      setHasUnsavedOpenDraft(false);

      const result = await recordAttempt({
        questionId: queue.currentQuestionId,
        passed: input.passed,
        isRetryInSession: queue.isCurrentRetry,
        openAnswer: input.openAnswer,
      });

      setPendingSubmission({
        passed: input.passed,
        goalStatus: result.nextGoalStatus,
      });
    },
    [queue.currentQuestionId, queue.isCurrentRetry, recordAttempt]
  );

  const advanceToNext = useCallback((): SessionSummary | null => {
    if (pendingSubmission === null) {
      return null;
    }

    const nextQueue = answerCurrentSessionQuestion(queue, {
      passed: pendingSubmission.passed,
    });
    const resolvedGoalStatus = pendingSubmission.goalStatus ?? dailyGoalStatus;

    setPendingSubmission(null);
    setQueue(nextQueue);
    setAttemptCounter((prev) => prev + 1);
    setHasUnsavedOpenDraft(false);

    if (!nextQueue.isComplete) {
      return null;
    }

    const summary: SessionSummary = {
      mode,
      totalQuestions: nextQueue.totalInitialCount,
      passedFirstTryCount: nextQueue.passedFirstTryIds.length,
      retriedCount: nextQueue.failedInSessionIds.length,
      completedCount: nextQueue.completedIds.length,
      goalMetToday: resolvedGoalStatus.goalMetToday,
      currentStreak: resolvedGoalStatus.currentStreak,
    };
    setLastSessionSummary(summary);
    return summary;
  }, [pendingSubmission, queue, dailyGoalStatus, mode, setLastSessionSummary]);

  return {
    isInitialized: sessionQuestions !== null,
    queue,
    currentQuestion,
    attemptKey: `${queue.currentQuestionId ?? 'done'}-${attemptCounter}`,
    hasUnsavedOpenDraft,
    setHasUnsavedOpenDraft,
    submitAttempt,
    advanceToNext,
  };
}
