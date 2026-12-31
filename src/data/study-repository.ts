import Storage from 'expo-sqlite/kv-store';

import {
  createInitialStreakState,
  createSystemClock,
  isValidLocalDateString,
  normalizeLegacyTopic,
  syncStreakForToday,
  validateSingleQuestion,
  type Clock,
  type DailyStreakState,
  type ImportedDraftQuestion,
  type LeitnerBox,
  type PersistedStudyState,
  type Question,
  type QuestionId,
  type QuestionProgress,
  type StudyRepository,
  type TimeOfDay,
  type UserSettings,
} from '@/domain';

export const STORAGE_SCHEMA_VERSION = 1 as const;

export const STORAGE_KEYS = {
  meta: 'duostudy.v1.meta',
  progress: 'duostudy.v1.progress',
  streak: 'duostudy.v1.streak',
  settings: 'duostudy.v1.settings',
  drafts: 'duostudy.v1.drafts',
  importDrafts: 'duostudy.v1.import_drafts',
  customQuestions: 'duostudy.v1.custom_questions',
} as const;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  dailyGoal: 5,
  selectedTopics: [],
  reminders: {
    enabled: false,
    dailyTime: '09:00',
    nudgeTime: '20:00',
  },
};

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createSqliteKvStore(): KeyValueStore {
  return {
    getItem(key: string): Promise<string | null> {
      return Storage.getItem(key);
    },
    setItem(key: string, value: string): Promise<void> {
      return Storage.setItem(key, value);
    },
    removeItem(key: string): Promise<void> {
      return Storage.removeItem(key);
    },
  };
}

export function createInMemoryKvStore(
  initialEntries: Readonly<Record<string, string>> = {}
): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initialEntries));
  return {
    async getItem(key: string): Promise<string | null> {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
    async removeItem(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimeOfDay(value: unknown): value is TimeOfDay {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) {
    return false;
  }
  const [hourStr, minuteStr] = value.split(':');
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function isLeitnerBox(value: unknown): value is LeitnerBox {
  return (
    value === 0 ||
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5
  );
}

function safeJsonParse(raw: string | null): unknown {
  if (raw === null) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function parseProgressMap(
  raw: string | null
): Readonly<Record<QuestionId, QuestionProgress>> {
  const parsed = safeJsonParse(raw);
  if (!isPlainRecord(parsed)) {
    return {};
  }

  const result: Record<QuestionId, QuestionProgress> = {};
  for (const [key, entry] of Object.entries(parsed)) {
    if (!isPlainRecord(entry)) continue;
    const {
      questionId,
      box,
      dueDate,
      lastReviewedDate,
      attempts,
      failures,
      lastOpenAnswer,
    } = entry;

    const resolvedId = typeof questionId === 'string' && questionId.length > 0 ? questionId : key;
    if (
      resolvedId.length === 0 ||
      !isLeitnerBox(box) ||
      !isValidLocalDateString(dueDate) ||
      !isValidLocalDateString(lastReviewedDate) ||
      typeof attempts !== 'number' ||
      !Number.isInteger(attempts) ||
      attempts < 0 ||
      typeof failures !== 'number' ||
      !Number.isInteger(failures) ||
      failures < 0
    ) {
      continue;
    }

    result[resolvedId] = {
      questionId: resolvedId,
      box,
      dueDate,
      lastReviewedDate,
      attempts,
      failures,
      ...(typeof lastOpenAnswer === 'string' ? { lastOpenAnswer } : {}),
    };
  }

  return result;
}

function parseStreakState(raw: string | null, clock: Clock): DailyStreakState {
  const parsed = safeJsonParse(raw);
  if (!isPlainRecord(parsed)) {
    return createInitialStreakState(clock);
  }

  const { currentStreak, bestStreak, lastGoalMetDate, todayDate, passedTodayIds } = parsed;

  if (
    typeof currentStreak !== 'number' ||
    !Number.isInteger(currentStreak) ||
    currentStreak < 0 ||
    typeof bestStreak !== 'number' ||
    !Number.isInteger(bestStreak) ||
    bestStreak < 0 ||
    (lastGoalMetDate !== null && !isValidLocalDateString(lastGoalMetDate)) ||
    !isValidLocalDateString(todayDate) ||
    !Array.isArray(passedTodayIds)
  ) {
    return createInitialStreakState(clock);
  }

  const validPassedIds = Array.from(
    new Set(
      passedTodayIds.filter(
        (item): item is string => typeof item === 'string' && item.length > 0
      )
    )
  );

  return syncStreakForToday(
    {
      currentStreak,
      bestStreak,
      lastGoalMetDate,
      todayDate,
      passedTodayIds: validPassedIds,
    },
    clock
  );
}

function parseUserSettings(raw: string | null): UserSettings {
  const parsed = safeJsonParse(raw);
  if (!isPlainRecord(parsed)) {
    return DEFAULT_USER_SETTINGS;
  }

  const rawGoal = parsed.dailyGoal;
  const dailyGoal =
    typeof rawGoal === 'number' &&
    Number.isInteger(rawGoal) &&
    rawGoal >= 1 &&
    rawGoal <= 50
      ? rawGoal
      : DEFAULT_USER_SETTINGS.dailyGoal;

  const selectedTopics = Array.isArray(parsed.selectedTopics)
    ? Array.from(
        new Set(
          parsed.selectedTopics
            .filter(
              (topic): topic is string =>
                typeof topic === 'string' && topic.trim().length > 0
            )
            .map((topic) => normalizeLegacyTopic(topic.trim()))
        )
      )
    : DEFAULT_USER_SETTINGS.selectedTopics;

  const rawReminders = isPlainRecord(parsed.reminders) ? parsed.reminders : null;
  const enabled =
    rawReminders !== null && typeof rawReminders.enabled === 'boolean'
      ? rawReminders.enabled
      : DEFAULT_USER_SETTINGS.reminders.enabled;
  const dailyTime =
    rawReminders !== null && isTimeOfDay(rawReminders.dailyTime)
      ? rawReminders.dailyTime
      : DEFAULT_USER_SETTINGS.reminders.dailyTime;
  const nudgeTime =
    rawReminders !== null && isTimeOfDay(rawReminders.nudgeTime)
      ? rawReminders.nudgeTime
      : DEFAULT_USER_SETTINGS.reminders.nudgeTime;

  return {
    dailyGoal,
    selectedTopics,
    reminders: {
      enabled,
      dailyTime,
      nudgeTime,
    },
  };
}

function parseOpenDraftsMap(
  raw: string | null
): Readonly<Record<QuestionId, string>> {
  const parsed = safeJsonParse(raw);
  if (!isPlainRecord(parsed)) {
    return {};
  }
  const result: Record<QuestionId, string> = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (key.length > 0 && typeof val === 'string' && val.trim().length > 0) {
      result[key] = val;
    }
  }
  return result;
}

function parseCustomQuestionsList(raw: string | null): readonly Question[] {
  const parsed = safeJsonParse(raw);
  if (!Array.isArray(parsed)) {
    return [];
  }
  const seenIds = new Set<string>();
  const questions: Question[] = [];
  for (const item of parsed) {
    const validated = validateSingleQuestion(item, seenIds);
    if (validated.ok) {
      seenIds.add(validated.value.id);
      questions.push(validated.value);
    }
  }
  return questions;
}

function parseImportDraftsList(
  raw: string | null
): readonly ImportedDraftQuestion[] {
  const parsed = safeJsonParse(raw);
  if (!Array.isArray(parsed)) {
    return [];
  }
  const seenDraftIds = new Set<string>();
  const seenQuestionIds = new Set<string>();
  const drafts: ImportedDraftQuestion[] = [];
  for (const entry of parsed) {
    if (!isPlainRecord(entry)) continue;
    const { draftId, createdAtIso, question } = entry;
    if (
      typeof draftId !== 'string' ||
      draftId.trim().length === 0 ||
      seenDraftIds.has(draftId) ||
      typeof createdAtIso !== 'string' ||
      createdAtIso.trim().length === 0
    ) {
      continue;
    }
    const validated = validateSingleQuestion(question, seenQuestionIds);
    if (!validated.ok) continue;
    seenDraftIds.add(draftId);
    seenQuestionIds.add(validated.value.id);
    drafts.push({
      draftId,
      createdAtIso,
      question: validated.value,
    });
  }
  return drafts;
}

async function ensureSchemaVersion(store: KeyValueStore): Promise<void> {
  const rawMeta = await store.getItem(STORAGE_KEYS.meta);
  const parsedMeta = safeJsonParse(rawMeta);
  const existingVersion =
    isPlainRecord(parsedMeta) &&
    typeof parsedMeta.schemaVersion === 'number' &&
    Number.isInteger(parsedMeta.schemaVersion)
      ? parsedMeta.schemaVersion
      : 0;

  if (existingVersion < STORAGE_SCHEMA_VERSION) {
    // Forward migration hook (0 -> 1 initializes schema version metadata without wiping existing keys)
    await store.setItem(
      STORAGE_KEYS.meta,
      JSON.stringify({ schemaVersion: STORAGE_SCHEMA_VERSION })
    );
  }
}

export interface CreateStudyRepositoryOptions {
  readonly store?: KeyValueStore;
  readonly clock?: Clock;
}

export function createStudyRepository(
  options: CreateStudyRepositoryOptions = {}
): StudyRepository {
  const store = options.store ?? createSqliteKvStore();
  const clock = options.clock ?? createSystemClock();

  return {
    async loadState(): Promise<PersistedStudyState> {
      await ensureSchemaVersion(store);

      const [
        rawProgress,
        rawStreak,
        rawSettings,
        rawDrafts,
        rawImportDrafts,
        rawCustomQuestions,
      ] = await Promise.all([
        store.getItem(STORAGE_KEYS.progress),
        store.getItem(STORAGE_KEYS.streak),
        store.getItem(STORAGE_KEYS.settings),
        store.getItem(STORAGE_KEYS.drafts),
        store.getItem(STORAGE_KEYS.importDrafts),
        store.getItem(STORAGE_KEYS.customQuestions),
      ]);

      return {
        schemaVersion: STORAGE_SCHEMA_VERSION,
        progressById: parseProgressMap(rawProgress),
        streak: parseStreakState(rawStreak, clock),
        settings: parseUserSettings(rawSettings),
        openDraftsById: parseOpenDraftsMap(rawDrafts),
        importDrafts: parseImportDraftsList(rawImportDrafts),
        customQuestions: parseCustomQuestionsList(rawCustomQuestions),
      };
    },

    async saveProgress(
      progress: Readonly<Record<QuestionId, QuestionProgress>>
    ): Promise<void> {
      await store.setItem(STORAGE_KEYS.progress, JSON.stringify(progress));
    },

    async saveStreak(streak: DailyStreakState): Promise<void> {
      await store.setItem(STORAGE_KEYS.streak, JSON.stringify(streak));
    },

    async saveSettings(settings: UserSettings): Promise<void> {
      await store.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    },

    async saveOpenDrafts(
      drafts: Readonly<Record<QuestionId, string>>
    ): Promise<void> {
      await store.setItem(STORAGE_KEYS.drafts, JSON.stringify(drafts));
    },

    async saveImportDrafts(
      drafts: readonly ImportedDraftQuestion[]
    ): Promise<void> {
      await store.setItem(STORAGE_KEYS.importDrafts, JSON.stringify(drafts));
    },

    async saveCustomQuestions(questions: readonly Question[]): Promise<void> {
      await store.setItem(STORAGE_KEYS.customQuestions, JSON.stringify(questions));
    },

    async resetProgress(): Promise<void> {
      // Clears Leitner boxes, streaks, and ungraded answer drafts while keeping settings & approved customQuestions
      await Promise.all([
        store.removeItem(STORAGE_KEYS.progress),
        store.removeItem(STORAGE_KEYS.streak),
        store.removeItem(STORAGE_KEYS.drafts),
      ]);
    },
  };
}
