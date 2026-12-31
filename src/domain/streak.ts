import { diffCalendarDays } from './clock';
import type { Clock, DailyStreakState, LocalDateString, QuestionId } from './types';

export function createInitialStreakState(clock: Clock): DailyStreakState {
  return {
    currentStreak: 0,
    bestStreak: 0,
    lastGoalMetDate: null,
    todayDate: clock.today(),
    passedTodayIds: [],
  };
}

/**
 * Normalizes dailyGoal (>= 1) and caps it to `activeQuestionCount` when the bank is non-empty
 * so a goal larger than the active question bank remains achievable.
 */
export function computeEffectiveDailyGoal(
  dailyGoal: number,
  activeQuestionCount: number
): number {
  const normalizedGoal = Math.max(1, Math.floor(dailyGoal));
  if (activeQuestionCount <= 0) {
    return normalizedGoal;
  }
  return Math.min(normalizedGoal, Math.floor(activeQuestionCount));
}

function deduplicateIds(ids: readonly QuestionId[]): readonly QuestionId[] {
  if (ids.length <= 1) {
    return ids;
  }
  const unique = Array.from(new Set(ids));
  return unique.length === ids.length ? ids : unique;
}

/**
 * Reconciles persisted streak state against the injected clock's current local date:
 * - Resets `passedTodayIds` when a new local calendar day begins.
 * - Preserves `currentStreak` if yesterday's goal was met (`gap === 1`) or if the user
 *   travelled westward into an earlier local calendar date (`gap <= 0`).
 * - Resets `currentStreak` to `0` (preserving `bestStreak`) if 1+ full days were missed (`gap > 1`).
 */
export function syncStreakForToday(state: DailyStreakState, clock: Clock): DailyStreakState {
  const today = clock.today();
  const dedupedPassed = deduplicateIds(state.passedTodayIds);

  let currentStreak = state.currentStreak;
  if (state.lastGoalMetDate === null) {
    currentStreak = 0;
  } else {
    const gapFromLastMet = diffCalendarDays(state.lastGoalMetDate, today);
    if (gapFromLastMet > 1) {
      currentStreak = 0;
    }
  }

  if (today === state.todayDate) {
    if (currentStreak === state.currentStreak && dedupedPassed === state.passedTodayIds) {
      return state;
    }
    return {
      ...state,
      currentStreak,
      passedTodayIds: dedupedPassed,
    };
  }

  // Defensive guard if device clock moved backwards or user travelled west across a date line
  if (today < state.todayDate) {
    return {
      ...state,
      currentStreak,
      todayDate: today,
      passedTodayIds: state.lastGoalMetDate === today ? dedupedPassed : [],
    };
  }

  return {
    currentStreak,
    bestStreak: state.bestStreak,
    lastGoalMetDate: state.lastGoalMetDate,
    todayDate: today,
    passedTodayIds: [],
  };
}

export interface RecordPassedQuestionParams {
  readonly state: DailyStreakState;
  readonly questionId: QuestionId;
  readonly dailyGoal: number;
  readonly activeQuestionCount: number;
  readonly clock: Clock;
}

export function recordPassedQuestionForDay(
  params: RecordPassedQuestionParams
): DailyStreakState {
  const { questionId, dailyGoal, activeQuestionCount, clock } = params;
  const synced = syncStreakForToday(params.state, clock);

  if (activeQuestionCount <= 0) {
    return synced;
  }

  const nextPassedTodayIds = synced.passedTodayIds.includes(questionId)
    ? synced.passedTodayIds
    : [...synced.passedTodayIds, questionId];

  const effectiveGoal = computeEffectiveDailyGoal(dailyGoal, activeQuestionCount);
  // Treat lastGoalMetDate >= todayDate as already credited so westward timezone shifts never reset a streak to 1
  const alreadyCredited =
    synced.lastGoalMetDate !== null && synced.lastGoalMetDate >= synced.todayDate;

  if (alreadyCredited || nextPassedTodayIds.length < effectiveGoal) {
    if (nextPassedTodayIds === synced.passedTodayIds) {
      return synced;
    }
    return {
      ...synced,
      passedTodayIds: nextPassedTodayIds,
    };
  }

  const extendsYesterday =
    synced.lastGoalMetDate !== null &&
    diffCalendarDays(synced.lastGoalMetDate, synced.todayDate) === 1;

  const nextCurrentStreak = extendsYesterday ? synced.currentStreak + 1 : 1;
  const nextBestStreak = Math.max(synced.bestStreak, nextCurrentStreak);

  return {
    currentStreak: nextCurrentStreak,
    bestStreak: nextBestStreak,
    lastGoalMetDate: synced.todayDate,
    todayDate: synced.todayDate,
    passedTodayIds: nextPassedTodayIds,
  };
}

export interface DailyGoalStatus {
  readonly todayDate: LocalDateString;
  readonly passedCount: number;
  readonly effectiveGoal: number;
  readonly goalMetToday: boolean;
  readonly currentStreak: number;
  readonly bestStreak: number;
}

export function getDailyGoalStatus(params: {
  readonly state: DailyStreakState;
  readonly dailyGoal: number;
  readonly activeQuestionCount: number;
  readonly clock: Clock;
  readonly validQuestionIds?: ReadonlySet<QuestionId>;
}): DailyGoalStatus {
  const synced = syncStreakForToday(params.state, params.clock);
  const effectiveGoal = computeEffectiveDailyGoal(params.dailyGoal, params.activeQuestionCount);
  const eligiblePassedIds =
    params.validQuestionIds !== undefined
      ? synced.passedTodayIds.filter((id) => params.validQuestionIds?.has(id))
      : synced.passedTodayIds;
  const passedCount = params.activeQuestionCount <= 0 ? 0 : eligiblePassedIds.length;
  const goalMetToday =
    params.activeQuestionCount > 0 &&
    ((synced.lastGoalMetDate !== null && synced.lastGoalMetDate >= synced.todayDate) ||
      passedCount >= effectiveGoal);

  return {
    todayDate: synced.todayDate,
    passedCount,
    effectiveGoal,
    goalMetToday,
    currentStreak: synced.currentStreak,
    bestStreak: synced.bestStreak,
  };
}
