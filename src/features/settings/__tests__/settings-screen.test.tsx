import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Keyboard, Platform, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  createInMemoryKvStore,
  createNotificationScheduler,
  createStudyRepository,
  STORAGE_KEYS,
  type DriverScheduleInput,
  type NotificationsDriver,
  type PermissionSnapshot,
} from '@/data';
import {
  DAILY_REMINDER_ID,
  formatLocalDate,
  type Clock,
  type LocalDateString,
  type Question,
  type ValidationResult,
} from '@/domain';
import {
  HomeScreen,
  StudyProvider,
  type AppStateListener,
} from '@/features/study';

import { SettingsScreen } from '../settings-screen';

const TEST_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

class MutableClock implements Clock {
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

const sampleBank: ValidationResult = {
  ok: true,
  value: {
    version: 1,
    questions: [
      {
        id: 'c-1',
        type: 'mcq',
        topic: 'caching',
        difficulty: 1,
        prompt: 'Caching Q1?',
        options: ['A', 'B'],
        answerIndex: 0,
        hint: 'Hint',
        explanation: 'Explanation',
      },
      {
        id: 'c-2',
        type: 'mcq',
        topic: 'caching',
        difficulty: 2,
        prompt: 'Caching Q2?',
        options: ['A', 'B'],
        answerIndex: 1,
        hint: 'Hint',
        explanation: 'Explanation',
      },
      {
        id: 'd-1',
        type: 'mcq',
        topic: 'databases',
        difficulty: 1,
        prompt: 'Databases Q1?',
        options: ['A', 'B'],
        answerIndex: 0,
        hint: 'Hint',
        explanation: 'Explanation',
      },
    ] satisfies readonly Question[],
  },
};

function makeMockDriver(
  permissionResult: PermissionSnapshot,
  platformOS: string = 'ios'
) {
  let perm = permissionResult;
  const scheduledList: DriverScheduleInput[] = [];

  const driver: NotificationsDriver = {
    platformOS,
    ensureAndroidChannel: jest.fn(async () => {}),
    getPermissions: jest.fn(async () => perm),
    requestPermissions: jest.fn(async () => {
      perm = permissionResult;
      return perm;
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

  return {
    driver,
    scheduledList,
    hasId: (id: string) => scheduledList.some((item) => item.identifier === id),
    getById: (id: string) => scheduledList.find((item) => item.identifier === id),
  };
}

function createAppStateHarness() {
  const listeners = new Set<AppStateListener>();
  return {
    subscribe: (listener: AppStateListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: (status: AppStateStatus) => {
      for (const listener of Array.from(listeners)) {
        listener(status);
      }
    },
  };
}

describe('SettingsScreen and reminder lifecycle', () => {
  const originalPlatformOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
    jest.restoreAllMocks();
  });

  it('tops up the 14-day nudge window on launch and on foreground return without duplicates, and skips past-today nudges', async () => {
    const clock = new MutableClock(new Date(2026, 11, 31, 10, 0, 0));
    const appState = createAppStateHarness();
    const store = createInMemoryKvStore({
      [STORAGE_KEYS.settings]: JSON.stringify({
        dailyGoal: 5,
        selectedTopics: [],
        reminders: {
          enabled: true,
          dailyTime: '09:00',
          nudgeTime: '20:00',
        },
      }),
    });
    const repository = createStudyRepository({ store, clock });
    const { driver, scheduledList, hasId } = makeMockDriver({
      granted: true,
      status: 'granted',
      canAskAgain: true,
    });
    const reminderScheduler = createNotificationScheduler(driver);

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          reminderScheduler={reminderScheduler}
          clock={clock}
          bankResult={sampleBank}
          subscribeAppState={appState.subscribe}>
          <HomeScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    // 1. Launch top-up: 1 daily + 14 nudges (2026-12-31 .. 2027-01-13), zero duplicates
    await waitFor(() => {
      expect(scheduledList).toHaveLength(15);
    });
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(15);
    expect(hasId('duostudy-nudge-2026-12-31')).toBe(true);
    expect(hasId('duostudy-nudge-2027-01-13')).toBe(true);

    // 2. Advance clock 3 days to 2027-01-03 08:30 and return app to foreground -> tops up to 2027-01-03 .. 2027-01-16 without duplicates
    clock.set(new Date(2027, 0, 3, 8, 30, 0));
    await act(async () => {
      appState.emit('background');
      appState.emit('active');
    });

    await waitFor(() => {
      expect(hasId('duostudy-nudge-2027-01-16')).toBe(true);
    });
    expect(scheduledList).toHaveLength(15);
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(15);
    expect(hasId('duostudy-nudge-2026-12-31')).toBe(false);
    expect(hasId('duostudy-nudge-2027-01-03')).toBe(true);

    // 3. Advance clock past today's 20:00 nudge (2027-01-03 21:10) and return to foreground -> today's past nudge is skipped
    clock.set(new Date(2027, 0, 3, 21, 10, 0));
    await act(async () => {
      appState.emit('background');
      appState.emit('active');
    });

    await waitFor(() => {
      expect(hasId('duostudy-nudge-2027-01-03')).toBe(false);
    });
    expect(scheduledList).toHaveLength(14); // 1 daily + 13 future nudges (2027-01-04 .. 2027-01-16)
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(14);
    expect(hasId('duostudy-nudge-2027-01-04')).toBe(true);
  });

  it('uses iOS DateTimePicker, keeps today nudge omitted when rescheduling after goal is met, and restores today nudge when resetting progress', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'ios',
    });

    const clock = new MutableClock(new Date(2026, 11, 31, 11, 0, 0));
    // Today's goal (1) is ALREADY met on 2026-12-31!
    const store = createInMemoryKvStore({
      [STORAGE_KEYS.streak]: JSON.stringify({
        currentStreak: 2,
        bestStreak: 4,
        lastGoalMetDate: '2026-12-31',
        todayDate: '2026-12-31',
        passedTodayIds: ['c-1'],
      }),
      [STORAGE_KEYS.settings]: JSON.stringify({
        dailyGoal: 1,
        selectedTopics: [],
        reminders: {
          enabled: true,
          dailyTime: '09:00',
          nudgeTime: '20:00',
        },
      }),
    });
    const repository = createStudyRepository({ store, clock });
    const { driver, scheduledList, hasId, getById } = makeMockDriver(
      {
        granted: true,
        status: 'granted',
        canAskAgain: true,
      },
      'ios'
    );
    const reminderScheduler = createNotificationScheduler(driver);

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          reminderScheduler={reminderScheduler}
          clock={clock}
          bankResult={sampleBank}>
          <SettingsScreen />
          <HomeScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    // Launch with goal already met: today's nudge is NOT scheduled
    await waitFor(() => {
      expect(scheduledList).toHaveLength(14);
    });
    expect(hasId('duostudy-nudge-2026-12-31')).toBe(false);

    // Change daily reminder time via iOS DateTimePicker to 08:25
    await fireEvent.press(
      screen.getByRole('button', { name: 'Change daily reminder time' })
    );
    const iosPicker = screen.getByTestId('ios-time-picker-daily');
    const pickedMorning = new Date(2000, 0, 1, 8, 25, 0, 0);
    await fireEvent(iosPicker, 'change', {
      nativeEvent: { timestamp: pickedMorning.getTime(), utcOffset: 0 },
    });
    await fireEvent.press(
      screen.getByRole('button', { name: 'Confirm time picker' })
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Daily reminder time 08:25')).toBeTruthy();
    });

    // Everything was rescheduled to 08:25, AND because today's goal is still met, today's nudge was NOT recreated
    expect(getById(DAILY_REMINDER_ID)?.trigger).toEqual({
      type: 'daily',
      hour: 8,
      minute: 25,
    });
    expect(scheduledList).toHaveLength(14);
    expect(hasId('duostudy-nudge-2026-12-31')).toBe(false);
    expect(hasId('duostudy-nudge-2027-01-01')).toBe(true);

    // Resetting progress clears today's goal-met status and reschedules everything (recreating today's 20:00 nudge since 11:00 < 20:00)
    await fireEvent.press(screen.getByRole('button', { name: 'Reset progress' }));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Confirm reset progress' })
    );

    await waitFor(() => {
      expect(screen.getByText('Study progress has been reset.')).toBeTruthy();
    });
    expect(scheduledList).toHaveLength(15);
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(15);
    expect(hasId('duostudy-nudge-2026-12-31')).toBe(true);
  });

  it('uses DateTimePickerAndroid.open on Android and updates daily goal and topic filters', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    const openSpy = jest
      .spyOn(DateTimePickerAndroid, 'open')
      .mockImplementation((params) => {
        const pickedEvening = new Date(2000, 0, 1, 21, 15, 0, 0);
        params.onValueChange?.(
          {
            nativeEvent: {
              timestamp: pickedEvening.getTime(),
              utcOffset: 0,
            },
          },
          pickedEvening
        );
      });

    const clock = new MutableClock(new Date(2026, 11, 31, 10, 0, 0));
    const store = createInMemoryKvStore({
      [STORAGE_KEYS.settings]: JSON.stringify({
        dailyGoal: 5,
        selectedTopics: [],
        reminders: {
          enabled: true,
          dailyTime: '09:00',
          nudgeTime: '20:00',
        },
      }),
    });
    const repository = createStudyRepository({ store, clock });
    const { driver, scheduledList, getById } = makeMockDriver(
      {
        granted: true,
        status: 'granted',
        canAskAgain: true,
      },
      'android'
    );
    const reminderScheduler = createNotificationScheduler(driver);

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          reminderScheduler={reminderScheduler}
          clock={clock}
          bankResult={sampleBank}>
          <SettingsScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Active pool: 3 questions')).toBeTruthy();
    });

    // Clamp custom daily goal > 50 down to 50
    await fireEvent.changeText(screen.getByLabelText('Custom daily goal'), '99');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply custom daily goal' })
    );
    await waitFor(() => {
      expect(
        screen.getByLabelText('Current daily goal 50 questions')
      ).toBeTruthy();
    });

    // Filter topic to Caching (2 questions)
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'Filter topic Caching' })
    );
    await waitFor(() => {
      expect(screen.getByText('Active pool: 2 questions')).toBeTruthy();
    });

    // Change later nudge time via Android dialog -> 21:15
    await fireEvent.press(
      screen.getByRole('button', { name: 'Change later nudge time' })
    );
    expect(openSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByLabelText('Later nudge time 21:15')).toBeTruthy();
    });

    const todayNudge = getById('duostudy-nudge-2026-12-31');
    expect(todayNudge?.trigger.type).toBe('date');
    if (todayNudge?.trigger.type === 'date') {
      expect(todayNudge.trigger.date.getHours()).toBe(21);
      expect(todayNudge.trigger.date.getMinutes()).toBe(15);
    }
    expect(scheduledList).toHaveLength(15);
    expect(new Set(scheduledList.map((n) => n.identifier)).size).toBe(15);
  });

  it('displays permission denied alert and does not schedule reminders when OS permission is denied', async () => {
    const clock = new MutableClock(new Date(2026, 11, 31, 10, 0, 0));
    const repository = createStudyRepository({
      store: createInMemoryKvStore(),
      clock,
    });
    const { driver, scheduledList } = makeMockDriver({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });
    const reminderScheduler = createNotificationScheduler(driver);

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          reminderScheduler={reminderScheduler}
          clock={clock}
          bankResult={sampleBank}>
          <SettingsScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Notification permission denied')
      ).toBeTruthy();
    });

    await fireEvent(
      screen.getByRole('switch', { name: 'Enable daily reminders' }),
      'valueChange',
      true
    );

    await waitFor(() => {
      expect(driver.requestPermissions).toHaveBeenCalled();
    });
    expect(scheduledList).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: 'Open System Settings' })
    ).toBeTruthy();
  });

  it('shows immediate confirmation feedback and dismisses keyboard when Apply is tapped (after typing, clamping, or stepper adjustment)', async () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    const clock = new MutableClock(new Date(2026, 11, 31, 10, 0, 0));
    const repository = createStudyRepository({
      store: createInMemoryKvStore(),
      clock,
    });

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          clock={clock}
          bankResult={sampleBank}>
          <SettingsScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByLabelText('Current daily goal 5 questions')
      ).toBeTruthy();
    });

    // 1. Adjust via '+' stepper -> shows saved feedback, and tapping Apply still responds with confirmation & dismisses keyboard
    await fireEvent.press(
      screen.getByRole('button', { name: 'Increase daily goal' })
    );
    await waitFor(() => {
      expect(screen.getByText('Saved: 6 questions per day.')).toBeTruthy();
    });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply custom daily goal' })
    );
    expect(dismissSpy).toHaveBeenCalled();
    expect(screen.getByText('Saved: 6 questions per day.')).toBeTruthy();

    // 2. Type custom goal 15 -> feedback clears while editing, Apply saves & confirms
    await fireEvent.changeText(screen.getByLabelText('Custom daily goal'), '15');
    expect(screen.queryByText('Saved: 6 questions per day.')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply custom daily goal' })
    );
    await waitFor(() => {
      expect(screen.getByText('Saved: 15 questions per day.')).toBeTruthy();
    });

    // 3. Out-of-bounds value 99 -> clamps to 50 and explains clamping
    await fireEvent.changeText(screen.getByLabelText('Custom daily goal'), '99');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply custom daily goal' })
    );
    await waitFor(() => {
      expect(
        screen.getByText('Saved: 50 questions per day (clamped to 1–50).')
      ).toBeTruthy();
    });

    // 4. Empty input -> shows validation error banner and restores valid number in input
    await fireEvent.changeText(screen.getByLabelText('Custom daily goal'), '   ');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply custom daily goal' })
    );
    expect(
      screen.getByText('Enter a whole number between 1 and 50.')
    ).toBeTruthy();
  });
});
