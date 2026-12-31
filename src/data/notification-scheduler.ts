import type * as NotificationsTypes from 'expo-notifications';
import { Platform } from 'react-native';

import {
  buildNudgeIdentifier,
  planReminderSchedule,
  type Clock,
  type LocalDateString,
  type ReminderPermissionState,
  type ReminderScheduler,
  type ReminderSettings,
} from '@/domain';

export const STUDY_REMINDER_CHANNEL_ID = 'study-reminders';

// Matches Notifications.IosAuthorizationStatus enum values without eager side-effect import
const IOS_AUTH_AUTHORIZED = 2;
const IOS_AUTH_PROVISIONAL = 3;
const IOS_AUTH_DENIED = 1;

export interface PermissionSnapshot {
  readonly granted: boolean;
  readonly status: string;
  readonly canAskAgain?: boolean;
  readonly iosStatus?: number;
}

export type DriverTriggerInput =
  | {
      readonly type: 'daily';
      readonly hour: number;
      readonly minute: number;
      readonly channelId?: string;
    }
  | {
      readonly type: 'date';
      readonly date: Date;
      readonly channelId?: string;
    };

export interface DriverScheduleInput {
  readonly identifier: string;
  readonly title: string;
  readonly body: string;
  readonly trigger: DriverTriggerInput;
}

export interface NotificationsDriver {
  readonly platformOS: string;
  ensureAndroidChannel(): Promise<void>;
  getPermissions(): Promise<PermissionSnapshot>;
  requestPermissions(): Promise<PermissionSnapshot>;
  cancelAllScheduled(): Promise<void>;
  cancelScheduledById(identifier: string): Promise<void>;
  schedule(input: DriverScheduleInput): Promise<string>;
}

function loadNotificationsModule(): typeof NotificationsTypes {
  // Lazy load so tests using mocked drivers or no-op schedulers never trigger remote push auto-registration side effects
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as typeof NotificationsTypes;
}

export function configureForegroundNotificationHandler(): void {
  if (Platform.OS === 'web') {
    return;
  }
  const Notifications = loadNotificationsModule();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function subscribeToNotificationResponses(
  onTap: () => void
): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }
  const Notifications = loadNotificationsModule();
  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      if (
        response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER
      ) {
        onTap();
      }
    }
  );
  return () => {
    subscription.remove();
  };
}

function normalizePermissionSnapshot(
  snapshot: PermissionSnapshot
): ReminderPermissionState {
  if (
    snapshot.granted ||
    snapshot.status === 'granted' ||
    snapshot.iosStatus === IOS_AUTH_PROVISIONAL ||
    snapshot.iosStatus === IOS_AUTH_AUTHORIZED
  ) {
    return 'granted';
  }

  if (
    snapshot.status === 'denied' ||
    snapshot.canAskAgain === false ||
    snapshot.iosStatus === IOS_AUTH_DENIED
  ) {
    return 'denied';
  }

  return 'undetermined';
}

export function createExpoNotificationsDriver(): NotificationsDriver {
  return {
    platformOS: Platform.OS,

    async ensureAndroidChannel(): Promise<void> {
      if (Platform.OS !== 'android') {
        return;
      }
      const Notifications = loadNotificationsModule();
      await Notifications.setNotificationChannelAsync(STUDY_REMINDER_CHANNEL_ID, {
        name: 'Daily Study Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    },

    async getPermissions(): Promise<PermissionSnapshot> {
      if (Platform.OS === 'web') {
        return { granted: false, status: 'denied', canAskAgain: false };
      }
      const Notifications = loadNotificationsModule();
      const res = await Notifications.getPermissionsAsync();
      return {
        granted: res.granted,
        status: res.status,
        canAskAgain: res.canAskAgain,
        iosStatus: res.ios?.status,
      };
    },

    async requestPermissions(): Promise<PermissionSnapshot> {
      if (Platform.OS === 'web') {
        return { granted: false, status: 'denied', canAskAgain: false };
      }
      const Notifications = loadNotificationsModule();
      const res = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: false,
          allowSound: true,
        },
      });
      return {
        granted: res.granted,
        status: res.status,
        canAskAgain: res.canAskAgain,
        iosStatus: res.ios?.status,
      };
    },

    async cancelAllScheduled(): Promise<void> {
      if (Platform.OS === 'web') {
        return;
      }
      const Notifications = loadNotificationsModule();
      await Notifications.cancelAllScheduledNotificationsAsync();
    },

    async cancelScheduledById(identifier: string): Promise<void> {
      if (Platform.OS === 'web') {
        return;
      }
      const Notifications = loadNotificationsModule();
      await Notifications.cancelScheduledNotificationAsync(identifier);
    },

    async schedule(input: DriverScheduleInput): Promise<string> {
      if (Platform.OS === 'web') {
        return input.identifier;
      }

      const Notifications = loadNotificationsModule();
      const trigger: NotificationsTypes.NotificationTriggerInput =
        input.trigger.type === 'daily'
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DAILY,
              hour: input.trigger.hour,
              minute: input.trigger.minute,
              channelId: input.trigger.channelId,
            }
          : {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: input.trigger.date,
              channelId: input.trigger.channelId,
            };

      return Notifications.scheduleNotificationAsync({
        identifier: input.identifier,
        content: {
          title: input.title,
          body: input.body,
          sound: true,
        },
        trigger,
      });
    },
  };
}

export function createNotificationScheduler(
  driver: NotificationsDriver = createExpoNotificationsDriver()
): ReminderScheduler {
  const channelId =
    driver.platformOS === 'android' ? STUDY_REMINDER_CHANNEL_ID : undefined;

  let queueTail: Promise<void> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(task, task);
    queueTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  return {
    async getPermissionStatus(): Promise<ReminderPermissionState> {
      const snapshot = await driver.getPermissions();
      return normalizePermissionSnapshot(snapshot);
    },

    async requestPermission(): Promise<ReminderPermissionState> {
      await driver.ensureAndroidChannel();
      const current = normalizePermissionSnapshot(await driver.getPermissions());
      if (current === 'granted') {
        return 'granted';
      }
      const requested = await driver.requestPermissions();
      return normalizePermissionSnapshot(requested);
    },

    syncSchedule(params: {
      readonly settings: ReminderSettings;
      readonly goalMetToday: boolean;
      readonly clock: Clock;
    }): Promise<ReminderPermissionState> {
      return enqueue(async () => {
        await driver.ensureAndroidChannel();
        const permission = normalizePermissionSnapshot(
          await driver.getPermissions()
        );
        const plan = planReminderSchedule({
          settings: params.settings,
          permission,
          goalMetToday: params.goalMetToday,
          clock: params.clock,
        });

        if (plan.shouldCancelAll) {
          await driver.cancelAllScheduled();
        } else if (plan.cancelTodayNudgeId !== null) {
          await driver.cancelScheduledById(plan.cancelTodayNudgeId);
        }

        if (plan.daily !== null) {
          await driver.schedule({
            identifier: plan.daily.identifier,
            title: plan.daily.title,
            body: plan.daily.body,
            trigger: {
              type: 'daily',
              hour: plan.daily.hour,
              minute: plan.daily.minute,
              ...(channelId !== undefined ? { channelId } : {}),
            },
          });
        }

        for (const nudge of plan.nudges) {
          await driver.schedule({
            identifier: nudge.identifier,
            title: nudge.title,
            body: nudge.body,
            trigger: {
              type: 'date',
              date: nudge.fireAt,
              ...(channelId !== undefined ? { channelId } : {}),
            },
          });
        }

        return permission;
      });
    },

    cancelTodayNudge(today: LocalDateString): Promise<void> {
      return enqueue(async () => {
        await driver.cancelScheduledById(buildNudgeIdentifier(today));
      });
    },
  };
}

export function createNoopReminderScheduler(
  initialPermission: ReminderPermissionState = 'undetermined'
): ReminderScheduler {
  return {
    async getPermissionStatus(): Promise<ReminderPermissionState> {
      return initialPermission;
    },
    async requestPermission(): Promise<ReminderPermissionState> {
      return initialPermission;
    },
    async syncSchedule(): Promise<ReminderPermissionState> {
      return initialPermission;
    },
    async cancelTodayNudge(): Promise<void> {},
  };
}
