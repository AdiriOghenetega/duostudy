import { addCalendarDays, parseLocalDate } from './clock';
import type { Clock, LocalDateString, ReminderSettings, TimeOfDay } from './types';

export const DAILY_REMINDER_ID = 'duostudy-daily-reminder';
export const NUDGE_ID_PREFIX = 'duostudy-nudge-';
export const DEFAULT_NUDGE_WINDOW_DAYS = 14;
export const MIN_DAILY_GOAL = 1;
export const MAX_DAILY_GOAL = 50;

export type ReminderPermissionState = 'granted' | 'denied' | 'undetermined';

export interface ParsedTimeOfDay {
  readonly hour: number;
  readonly minute: number;
}

export interface PlannedDailyNotification {
  readonly identifier: string;
  readonly kind: 'daily';
  readonly hour: number;
  readonly minute: number;
  readonly title: string;
  readonly body: string;
}

export interface PlannedNudgeNotification {
  readonly identifier: string;
  readonly kind: 'nudge';
  readonly date: LocalDateString;
  readonly fireAt: Date;
  readonly title: string;
  readonly body: string;
}

export interface ReminderSchedulePlan {
  readonly shouldCancelAll: boolean;
  readonly daily: PlannedDailyNotification | null;
  readonly nudges: readonly PlannedNudgeNotification[];
  readonly cancelTodayNudgeId: string | null;
}

export interface ReminderScheduler {
  getPermissionStatus(): Promise<ReminderPermissionState>;
  requestPermission(): Promise<ReminderPermissionState>;
  syncSchedule(params: {
    readonly settings: ReminderSettings;
    readonly goalMetToday: boolean;
    readonly clock: Clock;
  }): Promise<ReminderPermissionState>;
  cancelTodayNudge(today: LocalDateString): Promise<void>;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function clampDailyGoal(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_DAILY_GOAL;
  }
  const floored = Math.floor(value);
  return Math.min(MAX_DAILY_GOAL, Math.max(MIN_DAILY_GOAL, floored));
}

export function parseTimeOfDay(value: string): ParsedTimeOfDay | null {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const [hourStr, minuteStr] = value.split(':');
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

export function toMinutesSinceMidnight(time: ParsedTimeOfDay): number {
  return time.hour * 60 + time.minute;
}

export function isNudgeAfterDailyTime(
  dailyTime: TimeOfDay | string,
  nudgeTime: TimeOfDay | string
): boolean {
  const daily = parseTimeOfDay(dailyTime);
  const nudge = parseTimeOfDay(nudgeTime);
  if (daily === null || nudge === null) {
    return false;
  }
  return toMinutesSinceMidnight(nudge) > toMinutesSinceMidnight(daily);
}

/**
 * Steps a 24-hour HH:mm time by `deltaMinutes`, clamping within [00:00, 23:30]
 * so stepper buttons stay within the same calendar day.
 */
export function stepTimeOfDay(time: TimeOfDay, deltaMinutes: number): TimeOfDay {
  const parsed = parseTimeOfDay(time) ?? { hour: 9, minute: 0 };
  const currentTotal = toMinutesSinceMidnight(parsed);
  const clampedTotal = Math.min(23 * 60 + 30, Math.max(0, currentTotal + deltaMinutes));
  const nextHour = Math.floor(clampedTotal / 60);
  const nextMinute = clampedTotal % 60;
  return `${pad2(nextHour)}:${pad2(nextMinute)}` as TimeOfDay;
}

export function timeOfDayToDate(
  time: TimeOfDay,
  referenceDate: Date = new Date(2000, 0, 1, 0, 0, 0, 0)
): Date {
  const parsed = parseTimeOfDay(time) ?? { hour: 9, minute: 0 };
  return new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    parsed.hour,
    parsed.minute,
    0,
    0
  );
}

export function dateToTimeOfDay(date: Date): TimeOfDay {
  const hour = pad2(date.getHours());
  const minute = pad2(date.getMinutes());
  return `${hour}:${minute}` as TimeOfDay;
}

export function buildNudgeIdentifier(date: LocalDateString): string {
  return `${NUDGE_ID_PREFIX}${date}`;
}

export interface PlanReminderScheduleParams {
  readonly settings: ReminderSettings;
  readonly permission: ReminderPermissionState;
  readonly goalMetToday: boolean;
  readonly clock: Clock;
  readonly windowDays?: number;
}

export function planReminderSchedule(
  params: PlanReminderScheduleParams
): ReminderSchedulePlan {
  const {
    settings,
    permission,
    goalMetToday,
    clock,
    windowDays = DEFAULT_NUDGE_WINDOW_DAYS,
  } = params;

  if (!settings.enabled || permission !== 'granted') {
    return {
      shouldCancelAll: true,
      daily: null,
      nudges: [],
      cancelTodayNudgeId: null,
    };
  }

  const dailyParsed = parseTimeOfDay(settings.dailyTime);
  if (dailyParsed === null) {
    return {
      shouldCancelAll: true,
      daily: null,
      nudges: [],
      cancelTodayNudgeId: null,
    };
  }

  const daily: PlannedDailyNotification = {
    identifier: DAILY_REMINDER_ID,
    kind: 'daily',
    hour: dailyParsed.hour,
    minute: dailyParsed.minute,
    title: 'Time for System Design',
    body: 'Knock out your daily DuoStudy questions.',
  };

  const nudgeParsed = parseTimeOfDay(settings.nudgeTime);
  const hasValidNudge =
    nudgeParsed !== null &&
    toMinutesSinceMidnight(nudgeParsed) > toMinutesSinceMidnight(dailyParsed);

  if (!hasValidNudge || nudgeParsed === null) {
    return {
      shouldCancelAll: true,
      daily,
      nudges: [],
      cancelTodayNudgeId: null,
    };
  }

  const now = clock.now();
  const today = clock.today();
  const safeWindow = Math.max(1, Math.min(30, Math.floor(windowDays)));
  const nudges: PlannedNudgeNotification[] = [];

  for (let offset = 0; offset < safeWindow; offset += 1) {
    const targetDate = offset === 0 ? today : addCalendarDays(today, offset);
    if (offset === 0 && goalMetToday) {
      continue;
    }

    const { year, month, day } = parseLocalDate(targetDate);
    const fireAt = new Date(
      year,
      month - 1,
      day,
      nudgeParsed.hour,
      nudgeParsed.minute,
      0,
      0
    );

    if (fireAt.getTime() <= now.getTime()) {
      continue;
    }

    nudges.push({
      identifier: buildNudgeIdentifier(targetDate),
      kind: 'nudge',
      date: targetDate,
      fireAt,
      title: 'Keep Your Streak Alive',
      body: 'You still have system design questions left for today’s goal.',
    });
  }

  return {
    shouldCancelAll: true,
    daily,
    nudges,
    cancelTodayNudgeId: goalMetToday ? buildNudgeIdentifier(today) : null,
  };
}
