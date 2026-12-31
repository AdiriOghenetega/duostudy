import {
  DAILY_REMINDER_ID,
  formatLocalDate,
  type Clock,
  type LocalDateString,
  type ReminderSettings,
} from '@/domain';

import {
  createNotificationScheduler,
  STUDY_REMINDER_CHANNEL_ID,
  type DriverScheduleInput,
  type NotificationsDriver,
  type PermissionSnapshot,
} from '../notification-scheduler';

class MockClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = initial;
  }

  set(next: Date): void {
    this.current = next;
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  today(): LocalDateString {
    return formatLocalDate(this.current);
  }
}

function createMockNotificationsDriver(options: {
  readonly platformOS?: string;
  readonly initialPermission: PermissionSnapshot;
  readonly requestedPermission?: PermissionSnapshot;
}) {
  let currentPermission = options.initialPermission;
  const scheduledList: DriverScheduleInput[] = [];

  const driver: NotificationsDriver = {
    platformOS: options.platformOS ?? 'android',
    ensureAndroidChannel: jest.fn(async () => {}),
    getPermissions: jest.fn(async () => currentPermission),
    requestPermissions: jest.fn(async () => {
      currentPermission = options.requestedPermission ?? currentPermission;
      return currentPermission;
    }),
    cancelAllScheduled: jest.fn(async () => {
      scheduledList.length = 0;
    }),
    cancelScheduledById: jest.fn(async (id: string) => {
      for (let i = scheduledList.length - 1; i >= 0; i -= 1) {
        if (scheduledList[i]?.identifier === id) {
          scheduledList.splice(i, 1);
        }
      }
    }),
    schedule: jest.fn(async (input: DriverScheduleInput) => {
      scheduledList.push(input);
      return input.identifier;
    }),
  };

  return { driver, scheduledList };
}

describe('createNotificationScheduler with mocked notification API and clock', () => {
  const reminderSettings: ReminderSettings = {
    enabled: true,
    dailyTime: '09:00',
    nudgeTime: '20:00',
  };

  it('creates Android channel, schedules 1 daily + 14 nudges without duplicates, and omits today nudge once goal is met or when rescheduling', async () => {
    const clock = new MockClock(new Date(2026, 11, 31, 11, 0, 0));
    const { driver, scheduledList } = createMockNotificationsDriver({
      platformOS: 'android',
      initialPermission: { granted: true, status: 'granted', canAskAgain: true },
    });

    const scheduler = createNotificationScheduler(driver);

    // 1. Morning before meeting daily goal -> schedules 1 daily + 14 date nudges (2026-12-31 .. 2027-01-13)
    const permBefore = await scheduler.syncSchedule({
      settings: reminderSettings,
      goalMetToday: false,
      clock,
    });

    expect(permBefore).toBe('granted');
    expect(driver.ensureAndroidChannel).toHaveBeenCalled();
    expect(scheduledList).toHaveLength(15);
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(15);

    const dailyItem = scheduledList.find((n) => n.identifier === DAILY_REMINDER_ID);
    expect(dailyItem?.trigger).toEqual({
      type: 'daily',
      hour: 9,
      minute: 0,
      channelId: STUDY_REMINDER_CHANNEL_ID,
    });
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2026-12-31')
    ).toBe(true);
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2027-01-13')
    ).toBe(true);

    // 2. Afternoon after user meets daily goal -> rescheduling does NOT recreate today's nudge
    clock.set(new Date(2026, 11, 31, 16, 45, 0));
    await scheduler.syncSchedule({
      settings: { ...reminderSettings, dailyTime: '08:15' },
      goalMetToday: true,
      clock,
    });

    expect(scheduledList).toHaveLength(14); // 1 daily + 13 future nudges
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(14);
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2026-12-31')
    ).toBe(false);
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2027-01-01')
    ).toBe(true);
  });

  it('serializes overlapping syncSchedule calls without producing duplicate notifications and skips a nudge time already past today', async () => {
    // Local time is 21:05, which is already past nudgeTime (20:00) on 2026-12-31
    const clock = new MockClock(new Date(2026, 11, 31, 21, 5, 0));
    const { driver, scheduledList } = createMockNotificationsDriver({
      platformOS: 'ios',
      initialPermission: { granted: true, status: 'granted', canAskAgain: true },
    });

    const scheduler = createNotificationScheduler(driver);

    // Fire two concurrent syncSchedule calls (e.g. launch + immediate foreground event)
    await Promise.all([
      scheduler.syncSchedule({
        settings: reminderSettings,
        goalMetToday: false,
        clock,
      }),
      scheduler.syncSchedule({
        settings: reminderSettings,
        goalMetToday: false,
        clock,
      }),
    ]);

    // Today's 20:00 nudge is skipped because 21:05 > 20:00; 1 daily + 13 future nudges = 14 unique items, zero duplicates
    expect(scheduledList).toHaveLength(14);
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(14);
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2026-12-31')
    ).toBe(false);
    expect(
      scheduledList.some((n) => n.identifier === 'duostudy-nudge-2027-01-01')
    ).toBe(true);
  });

  it('handles denied permission gracefully without scheduling notifications', async () => {
    const clock = new MockClock(new Date(2026, 11, 31, 8, 30, 0));
    const { driver, scheduledList } = createMockNotificationsDriver({
      platformOS: 'ios',
      initialPermission: {
        granted: false,
        status: 'undetermined',
        canAskAgain: true,
      },
      requestedPermission: {
        granted: false,
        status: 'denied',
        canAskAgain: false,
      },
    });

    const scheduler = createNotificationScheduler(driver);
    const requestedStatus = await scheduler.requestPermission();
    expect(requestedStatus).toBe('denied');

    const syncStatus = await scheduler.syncSchedule({
      settings: reminderSettings,
      goalMetToday: false,
      clock,
    });
    expect(syncStatus).toBe('denied');
    expect(driver.cancelAllScheduled).toHaveBeenCalled();
    expect(driver.schedule).not.toHaveBeenCalled();
    expect(scheduledList).toHaveLength(0);
  });
});
