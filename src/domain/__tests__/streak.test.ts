import { formatLocalDate, parseLocalDate } from '../clock';
import {
  createInitialStreakState,
  getDailyGoalStatus,
  recordPassedQuestionForDay,
  syncStreakForToday,
} from '../streak';
import type { Clock, DailyStreakState, LocalDateString } from '../types';

class FakeClock implements Clock {
  private current: Date;

  constructor(initialLocalDate: Date) {
    this.current = initialLocalDate;
  }

  set(nextLocalDate: Date): void {
    this.current = nextLocalDate;
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  today(): LocalDateString {
    return formatLocalDate(this.current);
  }
}

describe('daily goal and streak with injected local clock', () => {
  it('uses the device local calendar date across local midnight (23:59 -> 00:01)', () => {
    // Use local Date constructor (year, monthIndex, day, hour, minute, second)
    const clock = new FakeClock(new Date(2026, 11, 31, 23, 59, 0));
    expect(clock.today()).toBe('2026-12-31');

    let state = createInitialStreakState(clock);

    // Goal is 2; pass 2 questions at 23:59 on Dec 31
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q1',
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(0);

    state = recordPassedQuestionForDay({
      state,
      questionId: 'q2',
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(1);
    expect(state.bestStreak).toBe(1);
    expect(state.lastGoalMetDate).toBe('2026-12-31');

    // Extra question on the same day does not double-increment streak
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q3',
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(1);
    expect(state.passedTodayIds).toEqual(['q1', 'q2', 'q3']);

    // Cross local midnight -> Jan 1, 2027 at 00:01
    clock.set(new Date(2027, 0, 1, 0, 1, 0));
    expect(clock.today()).toBe('2027-01-01');

    const statusJustAfterMidnight = getDailyGoalStatus({
      state,
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    // Streak stays alive at 1 on Jan 1 before goal is met, with 0 passed today
    expect(statusJustAfterMidnight.passedCount).toBe(0);
    expect(statusJustAfterMidnight.goalMetToday).toBe(false);
    expect(statusJustAfterMidnight.currentStreak).toBe(1);

    // Meet goal on Jan 1 -> streak advances to 2
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q4',
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q5',
      dailyGoal: 2,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(2);
    expect(state.bestStreak).toBe(2);
    expect(state.lastGoalMetDate).toBe('2027-01-01');
  });

  it('resets currentStreak after a missed day while preserving bestStreak', () => {
    const clock = new FakeClock(new Date(2026, 5, 10, 12, 0, 0));
    let state = createInitialStreakState(clock);

    // Day 1 (June 10): meet goal of 1 -> streak 1
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q1',
      dailyGoal: 1,
      activeQuestionCount: 10,
      clock,
    });
    // Day 2 (June 11): meet goal of 1 -> streak 2
    clock.set(new Date(2026, 5, 11, 18, 30, 0));
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q2',
      dailyGoal: 1,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(2);
    expect(state.bestStreak).toBe(2);

    // Skip June 12 completely; open app on June 13
    clock.set(new Date(2026, 5, 13, 9, 0, 0));
    const syncedAfterMiss = syncStreakForToday(state, clock);
    expect(syncedAfterMiss.currentStreak).toBe(0);
    expect(syncedAfterMiss.bestStreak).toBe(2);
    expect(syncedAfterMiss.passedTodayIds).toEqual([]);

    // Meet goal on June 13 -> new streak starts at 1, bestStreak remains 2
    state = recordPassedQuestionForDay({
      state: syncedAfterMiss,
      questionId: 'q3',
      dailyGoal: 1,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(1);
    expect(state.bestStreak).toBe(2);
  });

  it('handles an empty bank without advancing progress or falsely meeting the goal', () => {
    const clock = new FakeClock(new Date(2026, 11, 31, 10, 0, 0));
    let state = createInitialStreakState(clock);

    state = recordPassedQuestionForDay({
      state,
      questionId: 'non-existent',
      dailyGoal: 5,
      activeQuestionCount: 0,
      clock,
    });

    const status = getDailyGoalStatus({
      state,
      dailyGoal: 5,
      activeQuestionCount: 0,
      clock,
    });

    expect(status.passedCount).toBe(0);
    expect(status.effectiveGoal).toBe(5);
    expect(status.goalMetToday).toBe(false);
    expect(status.currentStreak).toBe(0);
  });

  it('caps effective daily goal to activeQuestionCount when dailyGoal is larger than the bank', () => {
    const clock = new FakeClock(new Date(2026, 11, 31, 14, 0, 0));
    let state = createInitialStreakState(clock);

    // Bank only has 3 questions, but user's dailyGoal is 10
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q1',
      dailyGoal: 10,
      activeQuestionCount: 3,
      clock,
    });
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q2',
      dailyGoal: 10,
      activeQuestionCount: 3,
      clock,
    });
    expect(state.currentStreak).toBe(0);

    state = recordPassedQuestionForDay({
      state,
      questionId: 'q3',
      dailyGoal: 10,
      activeQuestionCount: 3,
      clock,
    });

    const status = getDailyGoalStatus({
      state,
      dailyGoal: 10,
      activeQuestionCount: 3,
      clock,
    });

    expect(status.effectiveGoal).toBe(3);
    expect(status.passedCount).toBe(3);
    expect(status.goalMetToday).toBe(true);
    expect(status.currentStreak).toBe(1);
  });

  it('regression: rejects impossible calendar dates like 2026-02-31 in parseLocalDate', () => {
    expect(() => parseLocalDate('2026-02-31' as LocalDateString)).toThrow();
  });

  it('regression: preserves an active multi-day streak when travelling west across a timezone date boundary', () => {
    const clock = new FakeClock(new Date(2027, 0, 1, 1, 15, 0));
    let state: DailyStreakState = {
      currentStreak: 5,
      bestStreak: 5,
      lastGoalMetDate: '2027-01-01',
      todayDate: '2027-01-01',
      passedTodayIds: ['q1'],
    };

    // User flies west into a timezone where local calendar date is still 2026-12-31
    clock.set(new Date(2026, 11, 31, 18, 0, 0));
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q2',
      dailyGoal: 1,
      activeQuestionCount: 10,
      clock,
    });

    expect(state.currentStreak).toBe(5);
    expect(state.bestStreak).toBe(5);
    expect(state.lastGoalMetDate).toBe('2027-01-01');

    // Next calendar day after 2027-01-01 -> 2027-01-02 advances streak to 6
    clock.set(new Date(2027, 0, 2, 10, 0, 0));
    state = recordPassedQuestionForDay({
      state,
      questionId: 'q3',
      dailyGoal: 1,
      activeQuestionCount: 10,
      clock,
    });
    expect(state.currentStreak).toBe(6);
  });

  it('regression: ignores removed or filtered-out question IDs in passedTodayIds when validQuestionIds is supplied', () => {
    const clock = new FakeClock(new Date(2026, 11, 31, 12, 0, 0));
    const state = {
      currentStreak: 0,
      bestStreak: 0,
      lastGoalMetDate: null,
      todayDate: '2026-12-31' as LocalDateString,
      passedTodayIds: ['removed-id-1', 'removed-id-2', 'active-1'],
    };

    const status = getDailyGoalStatus({
      state,
      dailyGoal: 2,
      activeQuestionCount: 2,
      validQuestionIds: new Set(['active-1', 'active-2']),
      clock,
    });

    expect(status.passedCount).toBe(1);
    expect(status.effectiveGoal).toBe(2);
    expect(status.goalMetToday).toBe(false);
  });
});
