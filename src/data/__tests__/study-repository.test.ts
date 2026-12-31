import { formatLocalDate, selectSessionQuestions, type Clock, type Question } from '@/domain';

import {
  createInMemoryKvStore,
  createStudyRepository,
  DEFAULT_USER_SETTINGS,
  STORAGE_KEYS,
  STORAGE_SCHEMA_VERSION,
} from '../study-repository';

const fixedClock: Clock = {
  now: () => new Date(2026, 11, 31, 10, 0, 0),
  today: () => formatLocalDate(new Date(2026, 11, 31, 10, 0, 0)),
};

describe('createStudyRepository', () => {
  it('bootstraps schemaVersion 1 with safe defaults on a fresh store', async () => {
    const store = createInMemoryKvStore();
    const repo = createStudyRepository({ store, clock: fixedClock });

    const state = await repo.loadState();

    expect(state.schemaVersion).toBe(STORAGE_SCHEMA_VERSION);
    expect(state.progressById).toEqual({});
    expect(state.streak).toEqual({
      currentStreak: 0,
      bestStreak: 0,
      lastGoalMetDate: null,
      todayDate: '2026-12-31',
      passedTodayIds: [],
    });
    expect(state.settings).toEqual(DEFAULT_USER_SETTINGS);

    const rawMeta = await store.getItem(STORAGE_KEYS.meta);
    expect(rawMeta).toBe(JSON.stringify({ schemaVersion: 1 }));
  });

  it('persists progress, streak, and settings across reloads and survives content updates', async () => {
    const store = createInMemoryKvStore();
    const repo = createStudyRepository({ store, clock: fixedClock });

    await repo.saveProgress({
      'mcq-001': {
        questionId: 'mcq-001',
        box: 3,
        dueDate: '2027-01-07',
        lastReviewedDate: '2026-12-31',
        attempts: 3,
        failures: 0,
      },
      'removed-legacy-id': {
        questionId: 'removed-legacy-id',
        box: 0,
        dueDate: '2026-12-31',
        lastReviewedDate: '2026-12-31',
        attempts: 2,
        failures: 2,
      },
    });

    await repo.saveStreak({
      currentStreak: 4,
      bestStreak: 6,
      lastGoalMetDate: '2026-12-31',
      todayDate: '2026-12-31',
      passedTodayIds: ['mcq-001'],
    });

    await repo.saveSettings({
      dailyGoal: 8,
      selectedTopics: ['caching'],
      reminders: {
        enabled: true,
        dailyTime: '08:30',
        nudgeTime: '19:45',
      },
    });

    const loaded = await repo.loadState();
    expect(loaded.progressById['mcq-001']?.box).toBe(3);
    expect(loaded.streak.currentStreak).toBe(4);
    expect(loaded.settings.dailyGoal).toBe(8);

    // Content update simulation: mcq-001 prompt edited, removed-legacy-id deleted, mcq-999 added
    const updatedBank: readonly Question[] = [
      {
        id: 'mcq-001',
        type: 'mcq',
        topic: 'caching',
        difficulty: 2,
        prompt: 'Updated prompt wording?',
        options: ['A', 'B'],
        answerIndex: 1,
        hint: 'Hint',
        explanation: 'Explanation',
      },
      {
        id: 'mcq-999',
        type: 'mcq',
        topic: 'caching',
        difficulty: 1,
        prompt: 'Brand new question?',
        options: ['A', 'B'],
        answerIndex: 0,
        hint: 'Hint',
        explanation: 'Explanation',
      },
    ];

    // mcq-001 stays scheduled for 2027-01-07, removed-legacy-id is ignored, only mcq-999 is selected today
    const session = selectSessionQuestions({
      questions: updatedBank,
      progressById: loaded.progressById,
      today: '2026-12-31',
      limit: 5,
    });
    expect(session.map((q) => q.id)).toEqual(['mcq-999']);
  });

  it('recovers safely from corrupted JSON without crashing and resets progress while keeping settings', async () => {
    const store = createInMemoryKvStore({
      [STORAGE_KEYS.progress]: '{not-valid-json',
      [STORAGE_KEYS.streak]: '{"currentStreak": -5}',
      [STORAGE_KEYS.settings]: JSON.stringify({
        dailyGoal: 12,
        selectedTopics: ['databases'],
        reminders: { enabled: false, dailyTime: '09:00', nudgeTime: '20:00' },
      }),
    });
    const repo = createStudyRepository({ store, clock: fixedClock });

    const recovered = await repo.loadState();
    expect(recovered.progressById).toEqual({});
    expect(recovered.streak.currentStreak).toBe(0);
    expect(recovered.settings.dailyGoal).toBe(12);

    await repo.saveProgress({
      'open-001': {
        questionId: 'open-001',
        box: 1,
        dueDate: '2027-01-01',
        lastReviewedDate: '2026-12-31',
        attempts: 1,
        failures: 0,
        lastOpenAnswer: 'Use consistent hashing and cache-aside.',
      },
    });
    await repo.resetProgress();

    const afterReset = await repo.loadState();
    expect(afterReset.progressById).toEqual({});
    expect(afterReset.streak.currentStreak).toBe(0);
    expect(afterReset.settings.dailyGoal).toBe(12);
  });

  it('regression: does not crash on out-of-range persisted dates like 2026-99-99 or 2026-02-31 and deduplicates passedTodayIds', async () => {
    const store = createInMemoryKvStore({
      [STORAGE_KEYS.progress]: JSON.stringify({
        'bad-date-q': {
          questionId: 'bad-date-q',
          box: 1,
          dueDate: '2026-02-31',
          lastReviewedDate: '2026-99-99',
          attempts: 1,
          failures: 0,
        },
        'good-q': {
          questionId: 'good-q',
          box: 2,
          dueDate: '2027-01-03',
          lastReviewedDate: '2026-12-31',
          attempts: 2,
          failures: 0,
        },
      }),
      [STORAGE_KEYS.streak]: JSON.stringify({
        currentStreak: 3,
        bestStreak: 3,
        lastGoalMetDate: '2026-99-99',
        todayDate: '2026-12-31',
        passedTodayIds: ['good-q', 'good-q'],
      }),
    });

    const repo = createStudyRepository({ store, clock: fixedClock });
    const loaded = await repo.loadState();

    expect(loaded.progressById['bad-date-q']).toBeUndefined();
    expect(loaded.progressById['good-q']?.box).toBe(2);
    expect(loaded.streak.currentStreak).toBe(0);

    // Valid date with duplicate passedTodayIds deduplicates cleanly
    await store.setItem(
      STORAGE_KEYS.streak,
      JSON.stringify({
        currentStreak: 1,
        bestStreak: 1,
        lastGoalMetDate: '2026-12-30',
        todayDate: '2026-12-31',
        passedTodayIds: ['good-q', 'good-q', 'good-q'],
      })
    );
    const reloaded = await repo.loadState();
    expect(reloaded.streak.passedTodayIds).toEqual(['good-q']);
  });
});
