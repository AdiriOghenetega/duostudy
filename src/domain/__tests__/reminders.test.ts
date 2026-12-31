import { formatLocalDate } from '../clock';
import {
  buildNudgeIdentifier,
  clampDailyGoal,
  DAILY_REMINDER_ID,
  dateToTimeOfDay,
  isNudgeAfterDailyTime,
  parseTimeOfDay,
  planReminderSchedule,
  stepTimeOfDay,
  timeOfDayToDate,
} from '../reminders';
import type { Clock, LocalDateString, ReminderSettings } from '../types';

function makeClock(localDate: Date): Clock {
  return {
    now: () => new Date(localDate.getTime()),
    today: (): LocalDateString => formatLocalDate(localDate),
  };
}

describe('planReminderSchedule and reminder helpers', () => {
  const enabledSettings: ReminderSettings = {
    enabled: true,
    dailyTime: '09:00',
    nudgeTime: '20:00',
  };

  it('cancels all reminders and schedules nothing when disabled or when permission is not granted', () => {
    const clock = makeClock(new Date(2026, 11, 31, 8, 0, 0));

    const whenDisabled = planReminderSchedule({
      settings: { ...enabledSettings, enabled: false },
      permission: 'granted',
      goalMetToday: false,
      clock,
    });
    expect(whenDisabled).toEqual({
      shouldCancelAll: true,
      daily: null,
      nudges: [],
      cancelTodayNudgeId: null,
    });

    const whenDenied = planReminderSchedule({
      settings: enabledSettings,
      permission: 'denied',
      goalMetToday: false,
      clock,
    });
    expect(whenDenied).toEqual({
      shouldCancelAll: true,
      daily: null,
      nudges: [],
      cancelTodayNudgeId: null,
    });

    const whenUndetermined = planReminderSchedule({
      settings: enabledSettings,
      permission: 'undetermined',
      goalMetToday: false,
      clock,
    });
    expect(whenUndetermined.daily).toBeNull();
    expect(whenUndetermined.nudges).toEqual([]);
  });

  it('schedules the repeating daily reminder plus a 14-day rolling nudge window including today when goal is unmet and before nudgeTime', () => {
    const clock = makeClock(new Date(2026, 11, 31, 10, 15, 0));

    const plan = planReminderSchedule({
      settings: enabledSettings,
      permission: 'granted',
      goalMetToday: false,
      clock,
    });

    expect(plan.shouldCancelAll).toBe(true);
    expect(plan.cancelTodayNudgeId).toBeNull();
    expect(plan.daily).toEqual({
      identifier: DAILY_REMINDER_ID,
      kind: 'daily',
      hour: 9,
      minute: 0,
      title: 'Time for System Design',
      body: 'Knock out your daily DuoStudy questions.',
    });

    expect(plan.nudges).toHaveLength(14);
    expect(plan.nudges[0]?.date).toBe('2026-12-31');
    expect(plan.nudges[0]?.identifier).toBe(buildNudgeIdentifier('2026-12-31'));
    expect(plan.nudges[0]?.fireAt.getHours()).toBe(20);
    expect(plan.nudges[0]?.fireAt.getMinutes()).toBe(0);
    expect(plan.nudges[1]?.date).toBe('2027-01-01');
    expect(plan.nudges[13]?.date).toBe('2027-01-13');
  });

  it('cancels and omits today nudge once daily goal is met while keeping future days scheduled', () => {
    const clock = makeClock(new Date(2026, 11, 31, 14, 0, 0));

    const plan = planReminderSchedule({
      settings: enabledSettings,
      permission: 'granted',
      goalMetToday: true,
      clock,
    });

    expect(plan.daily?.identifier).toBe(DAILY_REMINDER_ID);
    expect(plan.cancelTodayNudgeId).toBe('duostudy-nudge-2026-12-31');
    expect(plan.nudges).toHaveLength(13);
    expect(plan.nudges.some((n) => n.date === '2026-12-31')).toBe(false);
    expect(plan.nudges[0]?.date).toBe('2027-01-01');
  });

  it('omits today nudge when current local time is already at or past today nudgeTime', () => {
    const clock = makeClock(new Date(2026, 11, 31, 20, 0, 0));

    const plan = planReminderSchedule({
      settings: enabledSettings,
      permission: 'granted',
      goalMetToday: false,
      clock,
    });

    expect(plan.daily?.identifier).toBe(DAILY_REMINDER_ID);
    expect(plan.nudges).toHaveLength(13);
    expect(plan.nudges[0]?.date).toBe('2027-01-01');
  });

  it('validates reminder times, steps HH:mm within a day, and clamps daily goal to 1..50', () => {
    expect(parseTimeOfDay('09:30')).toEqual({ hour: 9, minute: 30 });
    expect(parseTimeOfDay('24:00')).toBeNull();
    expect(parseTimeOfDay('bad')).toBeNull();

    expect(isNudgeAfterDailyTime('09:00', '20:00')).toBe(true);
    expect(isNudgeAfterDailyTime('20:00', '09:00')).toBe(false);
    expect(isNudgeAfterDailyTime('18:00', '18:00')).toBe(false);

    expect(stepTimeOfDay('09:00', 30)).toBe('09:30');
    expect(stepTimeOfDay('09:00', -30)).toBe('08:30');
    expect(stepTimeOfDay('00:00', -30)).toBe('00:00');
    expect(stepTimeOfDay('23:30', 30)).toBe('23:30');

    expect(clampDailyGoal(0)).toBe(1);
    expect(clampDailyGoal(51)).toBe(50);
    expect(clampDailyGoal(12.8)).toBe(12);

    const asDate = timeOfDayToDate('08:45');
    expect(asDate.getHours()).toBe(8);
    expect(asDate.getMinutes()).toBe(45);
    expect(dateToTimeOfDay(asDate)).toBe('08:45');
    expect(dateToTimeOfDay(new Date(2026, 11, 31, 7, 5, 0))).toBe('07:05');
  });

  it('tops up the rolling 14-day nudge window on later days with unique identifiers and no duplicates', () => {
    const laterClock = makeClock(new Date(2027, 0, 5, 9, 30, 0));

    const toppedUp = planReminderSchedule({
      settings: enabledSettings,
      permission: 'granted',
      goalMetToday: false,
      clock: laterClock,
    });

    expect(toppedUp.nudges).toHaveLength(14);
    expect(toppedUp.nudges[0]?.date).toBe('2027-01-05');
    expect(toppedUp.nudges[13]?.date).toBe('2027-01-18');

    const ids = toppedUp.nudges.map((n) => n.identifier);
    expect(new Set(ids).size).toBe(14);
  });
});
