import type { Clock, LocalDateString } from './types';

const MS_PER_DAY = 86_400_000;
const ISO_LOCAL_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Formats a Date using the device's local calendar components (YYYY-MM-DD),
 * avoiding UTC shifts around local midnight.
 */
export function formatLocalDate(date: Date): LocalDateString {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}` as LocalDateString;
}

/**
 * Validates both YYYY-MM-DD formatting and real Gregorian calendar existence
 * (rejecting values such as "2026-99-99" and "2026-02-31").
 */
export function isValidLocalDateString(value: unknown): value is LocalDateString {
  if (typeof value !== 'string' || !ISO_LOCAL_DATE_REGEX.test(value)) {
    return false;
  }
  const parts = value.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() + 1 === month &&
    probe.getUTCDate() === day
  );
}

export function parseLocalDate(dateStr: LocalDateString): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  if (!isValidLocalDateString(dateStr)) {
    throw new Error(`Invalid LocalDateString: "${dateStr}"`);
  }
  const parts = dateStr.split('-');
  return {
    year: Number(parts[0]),
    month: Number(parts[1]),
    day: Number(parts[2]),
  };
}

/**
 * Pure calendar-day addition unaffected by Daylight Saving Time 23h/25h transitions.
 */
export function addCalendarDays(dateStr: LocalDateString, daysToAdd: number): LocalDateString {
  const { year, month, day } = parseLocalDate(dateStr);
  const utcDate = new Date(Date.UTC(year, month - 1, day + daysToAdd));
  const nextYear = utcDate.getUTCFullYear();
  const nextMonth = pad2(utcDate.getUTCMonth() + 1);
  const nextDay = pad2(utcDate.getUTCDate());
  return `${nextYear}-${nextMonth}-${nextDay}` as LocalDateString;
}

/**
 * Exact integer calendar-day difference (toDate - fromDate), immune to DST transitions.
 */
export function diffCalendarDays(fromDate: LocalDateString, toDate: LocalDateString): number {
  const from = parseLocalDate(fromDate);
  const to = parseLocalDate(toDate);
  const fromUtcMs = Date.UTC(from.year, from.month - 1, from.day);
  const toUtcMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtcMs - fromUtcMs) / MS_PER_DAY);
}

export function createSystemClock(): Clock {
  return {
    now(): Date {
      return new Date();
    },
    today(): LocalDateString {
      return formatLocalDate(new Date());
    },
  };
}
