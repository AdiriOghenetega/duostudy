import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  createImportDraftGenerator,
  createNoopReminderScheduler,
  createNotificationScheduler,
  createStudyRepository,
  DEFAULT_USER_SETTINGS,
  formatValidationErrors,
  loadBundledQuestionBank,
  type GenerateFromTextResult,
  type ImportDraftGenerator,
} from '@/data';
import {
  createInitialStreakState,
  createSystemClock,
  getDailyGoalStatus,
  recordPassedQuestionForDay,
  recordQuestionAttempt,
  selectSessionQuestions,
  syncStreakForToday,
  validateSingleQuestion,
  type CanonicalTopicId,
  type Clock,
  type DailyGoalStatus,
  type DailyStreakState,
  type ImportedDraftQuestion,
  type Question,
  type QuestionId,
  type QuestionProgress,
  type ReminderPermissionState,
  type ReminderScheduler,
  type ReminderSettings,
  type SessionSummary,
  type StudyRepository,
  type UserSettings,
  type ValidationResult,
} from '@/domain';

export type StudyLoadStatus = 'loading' | 'ready' | 'error';

export interface RecordStudyAttemptInput {
  readonly questionId: QuestionId;
  readonly passed: boolean;
  readonly isRetryInSession: boolean;
  readonly openAnswer?: string;
}

export interface RecordStudyAttemptResult {
  readonly nextProgress: QuestionProgress;
  readonly nextStreak: DailyStreakState;
  readonly nextGoalStatus: DailyGoalStatus;
}

export interface GenerateDraftsActionInput {
  readonly text: string;
  readonly count?: number;
  readonly preferredTopic?: CanonicalTopicId;
  readonly sourceUrl?: string;
}

export interface StudyContextValue {
  readonly status: StudyLoadStatus;
  readonly errorMessage: string | null;
  readonly clock: Clock;
  readonly questions: readonly Question[];
  readonly customQuestions: readonly Question[];
  readonly importDrafts: readonly ImportedDraftQuestion[];
  readonly activeQuestions: readonly Question[];
  readonly eligibleDailyQuestions: readonly Question[];
  readonly failedQuestions: readonly Question[];
  readonly progressById: Readonly<Record<QuestionId, QuestionProgress>>;
  readonly openDraftsById: Readonly<Record<QuestionId, string>>;
  readonly streak: DailyStreakState;
  readonly settings: UserSettings;
  readonly dailyGoalStatus: DailyGoalStatus;
  readonly lastSessionSummary: SessionSummary | null;
  readonly reminderPermission: ReminderPermissionState;
  readonly reload: () => Promise<void>;
  readonly recordAttempt: (
    input: RecordStudyAttemptInput
  ) => Promise<RecordStudyAttemptResult>;
  readonly saveOpenDraft: (
    questionId: QuestionId,
    openAnswer: string
  ) => Promise<void>;
  readonly generateAndStageDrafts: (
    input: GenerateDraftsActionInput
  ) => Promise<GenerateFromTextResult>;
  readonly updateImportDraft: (
    draftId: string,
    updatedQuestion: Question
  ) => Promise<boolean>;
  readonly approveImportDraft: (draftId: string) => Promise<Question | null>;
  readonly discardImportDraft: (draftId: string) => Promise<void>;
  readonly deleteCustomQuestion: (questionId: QuestionId) => Promise<void>;
  readonly setLastSessionSummary: (summary: SessionSummary | null) => void;
  readonly updateSettings: (nextSettings: UserSettings) => Promise<void>;
  readonly setRemindersEnabled: (
    enabled: boolean
  ) => Promise<ReminderPermissionState>;
  readonly resetAllProgress: () => Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export type AppStateListener = (nextState: AppStateStatus) => void;
export type SubscribeAppState = (listener: AppStateListener) => () => void;

function defaultSubscribeAppState(listener: AppStateListener): () => void {
  const subscription = AppState.addEventListener('change', listener);
  return () => {
    subscription.remove();
  };
}

export interface StudyProviderProps {
  readonly children: ReactNode;
  readonly repository?: StudyRepository;
  readonly reminderScheduler?: ReminderScheduler;
  readonly importGenerator?: ImportDraftGenerator;
  readonly clock?: Clock;
  readonly bankResult?: ValidationResult;
  readonly subscribeAppState?: SubscribeAppState;
}

function buildActiveQuestionIds(
  questions: readonly Question[],
  selectedTopics: readonly string[]
): ReadonlySet<QuestionId> {
  if (selectedTopics.length === 0) {
    return new Set(questions.map((q) => q.id));
  }
  const topicSet = new Set(selectedTopics);
  const ids = new Set<QuestionId>();
  for (const q of questions) {
    if (topicSet.has(q.topic)) {
      ids.add(q.id);
    }
  }
  return ids;
}

export function StudyProvider({
  children,
  repository: injectedRepository,
  reminderScheduler: injectedReminderScheduler,
  importGenerator: injectedImportGenerator,
  clock: injectedClock,
  bankResult: injectedBankResult,
  subscribeAppState = defaultSubscribeAppState,
}: StudyProviderProps) {
  const clock = useMemo(() => injectedClock ?? createSystemClock(), [injectedClock]);
  const repository = useMemo(
    () => injectedRepository ?? createStudyRepository({ clock }),
    [injectedRepository, clock]
  );
  const reminderScheduler = useMemo(
    () =>
      injectedReminderScheduler ??
      (injectedRepository !== undefined
        ? createNoopReminderScheduler()
        : createNotificationScheduler()),
    [injectedReminderScheduler, injectedRepository]
  );
  const importGenerator = useMemo(
    () => injectedImportGenerator ?? createImportDraftGenerator(),
    [injectedImportGenerator]
  );
  const bankResult = useMemo(
    () => injectedBankResult ?? loadBundledQuestionBank(),
    [injectedBankResult]
  );

  const [repoStatus, setRepoStatus] = useState<StudyLoadStatus>('loading');
  const [repoError, setRepoError] = useState<string | null>(null);
  const [progressById, setProgressById] = useState<
    Readonly<Record<QuestionId, QuestionProgress>>
  >({});
  const [openDraftsById, setOpenDraftsById] = useState<
    Readonly<Record<QuestionId, string>>
  >({});
  const [importDrafts, setImportDrafts] = useState<
    readonly ImportedDraftQuestion[]
  >([]);
  const [customQuestions, setCustomQuestions] = useState<readonly Question[]>(
    []
  );
  const [streak, setStreak] = useState<DailyStreakState>(() =>
    createInitialStreakState(clock)
  );
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [lastSessionSummary, setLastSessionSummary] =
    useState<SessionSummary | null>(null);
  const [reminderPermission, setReminderPermission] =
    useState<ReminderPermissionState>('undetermined');

  const committedRef = useRef<{
    progressById: Readonly<Record<QuestionId, QuestionProgress>>;
    openDraftsById: Readonly<Record<QuestionId, string>>;
    importDrafts: readonly ImportedDraftQuestion[];
    customQuestions: readonly Question[];
    streak: DailyStreakState;
    settings: UserSettings;
  }>({
    progressById: {},
    openDraftsById: {},
    importDrafts: [],
    customQuestions: [],
    streak: createInitialStreakState(clock),
    settings: DEFAULT_USER_SETTINGS,
  });

  const safeGetPermission = useCallback(async (): Promise<ReminderPermissionState> => {
    try {
      return await reminderScheduler.getPermissionStatus();
    } catch {
      return 'undetermined';
    }
  }, [reminderScheduler]);

  const safeSyncReminders = useCallback(
    async (
      reminderSettings: ReminderSettings,
      goalMetToday: boolean
    ): Promise<ReminderPermissionState | null> => {
      try {
        return await reminderScheduler.syncSchedule({
          settings: reminderSettings,
          goalMetToday,
          clock,
        });
      } catch {
        return null;
      }
    },
    [reminderScheduler, clock]
  );

  const bundledQuestions: readonly Question[] = useMemo(
    () => (bankResult.ok ? bankResult.value.questions : []),
    [bankResult]
  );

  const questions: readonly Question[] = useMemo(
    () =>
      customQuestions.length === 0
        ? bundledQuestions
        : [...bundledQuestions, ...customQuestions],
    [bundledQuestions, customQuestions]
  );

  const bankErrorMessage = useMemo(
    () =>
      bankResult.ok
        ? null
        : `Invalid question bank:\n${formatValidationErrors(bankResult.errors)}`,
    [bankResult]
  );

  useEffect(() => {
    if (!bankResult.ok) {
      return;
    }

    let cancelled = false;
    Promise.all([repository.loadState(), safeGetPermission()])
      .then(async ([persisted, initialPerm]) => {
        if (cancelled) return;
        const loadedDrafts = persisted.openDraftsById ?? {};
        const loadedImportDrafts = persisted.importDrafts ?? [];
        const loadedCustom = persisted.customQuestions ?? [];

        committedRef.current = {
          progressById: persisted.progressById,
          openDraftsById: loadedDrafts,
          importDrafts: loadedImportDrafts,
          customQuestions: loadedCustom,
          streak: persisted.streak,
          settings: persisted.settings,
        };

        setProgressById(persisted.progressById);
        setOpenDraftsById(loadedDrafts);
        setImportDrafts(loadedImportDrafts);
        setCustomQuestions(loadedCustom);
        setStreak(persisted.streak);
        setSettings(persisted.settings);
        setReminderPermission(initialPerm);
        setRepoError(null);
        setRepoStatus('ready');

        if (persisted.settings.reminders.enabled) {
          const allLoadedQuestions = [
            ...bankResult.value.questions,
            ...loadedCustom,
          ];
          const activeIds = buildActiveQuestionIds(
            allLoadedQuestions,
            persisted.settings.selectedTopics
          );
          const goalStatus = getDailyGoalStatus({
            state: persisted.streak,
            dailyGoal: persisted.settings.dailyGoal,
            activeQuestionCount: activeIds.size,
            validQuestionIds: activeIds,
            clock,
          });
          const syncedPerm = await safeSyncReminders(
            persisted.settings.reminders,
            goalStatus.goalMetToday
          );
          if (!cancelled && syncedPerm !== null) {
            setReminderPermission(syncedPerm);
          }
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load saved study progress.';
        setRepoError(message);
        setRepoStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [bankResult, repository, safeGetPermission, safeSyncReminders, clock]);

  const reload = useCallback(async (): Promise<void> => {
    if (!bankResult.ok) {
      return;
    }
    setRepoStatus('loading');
    setRepoError(null);

    try {
      const [persisted, perm] = await Promise.all([
        repository.loadState(),
        safeGetPermission(),
      ]);
      const loadedDrafts = persisted.openDraftsById ?? {};
      const loadedImportDrafts = persisted.importDrafts ?? [];
      const loadedCustom = persisted.customQuestions ?? [];

      committedRef.current = {
        progressById: persisted.progressById,
        openDraftsById: loadedDrafts,
        importDrafts: loadedImportDrafts,
        customQuestions: loadedCustom,
        streak: persisted.streak,
        settings: persisted.settings,
      };
      setProgressById(persisted.progressById);
      setOpenDraftsById(loadedDrafts);
      setImportDrafts(loadedImportDrafts);
      setCustomQuestions(loadedCustom);
      setStreak(persisted.streak);
      setSettings(persisted.settings);
      setReminderPermission(perm);
      setRepoStatus('ready');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load saved study progress.';
      setRepoError(message);
      setRepoStatus('error');
    }
  }, [bankResult, repository, safeGetPermission]);

  const status: StudyLoadStatus = bankResult.ok ? repoStatus : 'error';
  const errorMessage: string | null = bankErrorMessage ?? repoError;

  const activeQuestions = useMemo(() => {
    if (settings.selectedTopics.length === 0) {
      return questions;
    }
    const topicSet = new Set(settings.selectedTopics);
    return questions.filter((q) => topicSet.has(q.topic));
  }, [questions, settings.selectedTopics]);

  const activeQuestionIds = useMemo(
    () => new Set(activeQuestions.map((q) => q.id)),
    [activeQuestions]
  );

  const lastAppStateRef = useRef<string>(AppState.currentState ?? 'active');

  useEffect(() => {
    if (status !== 'ready') {
      return;
    }

    let cancelled = false;

    const unsubscribe = subscribeAppState((nextAppState) => {
      const previousAppState = lastAppStateRef.current;
      lastAppStateRef.current = nextAppState;

      const returnedToForeground =
        (previousAppState === 'background' || previousAppState === 'inactive') &&
        nextAppState === 'active';

      if (!returnedToForeground) {
        return;
      }

      const latest = committedRef.current;
      const reconciledStreak = syncStreakForToday(latest.streak, clock);
      if (reconciledStreak !== latest.streak) {
        committedRef.current = { ...latest, streak: reconciledStreak };
        setStreak(reconciledStreak);
        void repository.saveStreak(reconciledStreak).catch(() => {});
      }

      if (latest.settings.reminders.enabled) {
        const allQuestions = [...bundledQuestions, ...latest.customQuestions];
        const currentActiveIds = buildActiveQuestionIds(
          allQuestions,
          latest.settings.selectedTopics
        );
        const refreshedGoalStatus = getDailyGoalStatus({
          state: reconciledStreak,
          dailyGoal: latest.settings.dailyGoal,
          activeQuestionCount: currentActiveIds.size,
          validQuestionIds: currentActiveIds,
          clock,
        });
        void safeSyncReminders(
          latest.settings.reminders,
          refreshedGoalStatus.goalMetToday
        ).then((perm) => {
          if (!cancelled && perm !== null) {
            setReminderPermission(perm);
          }
        });
      } else {
        void safeGetPermission().then((perm) => {
          if (!cancelled) {
            setReminderPermission(perm);
          }
        });
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    status,
    subscribeAppState,
    clock,
    repository,
    bundledQuestions,
    safeSyncReminders,
    safeGetPermission,
  ]);

  const dailyGoalStatus = useMemo(
    () =>
      getDailyGoalStatus({
        state: streak,
        dailyGoal: settings.dailyGoal,
        activeQuestionCount: activeQuestions.length,
        validQuestionIds: activeQuestionIds,
        clock,
      }),
    [streak, settings.dailyGoal, activeQuestions.length, activeQuestionIds, clock]
  );

  const failedQuestions = useMemo(
    () =>
      selectSessionQuestions({
        questions: activeQuestions,
        progressById,
        today: clock.today(),
        limit: Math.max(1, activeQuestions.length),
        mode: 'failed',
      }),
    [activeQuestions, progressById, clock]
  );

  const eligibleDailyQuestions = useMemo(() => {
    const remainingToday = dailyGoalStatus.effectiveGoal - dailyGoalStatus.passedCount;
    const sessionLimit =
      remainingToday > 0 ? remainingToday : dailyGoalStatus.effectiveGoal;

    return selectSessionQuestions({
      questions: activeQuestions,
      progressById,
      today: clock.today(),
      limit: sessionLimit,
      mode: 'daily',
    });
  }, [
    activeQuestions,
    progressById,
    clock,
    dailyGoalStatus.effectiveGoal,
    dailyGoalStatus.passedCount,
  ]);

  const saveOpenDraft = useCallback(
    async (questionId: QuestionId, openAnswer: string): Promise<void> => {
      const trimmed = openAnswer.trim();
      if (trimmed.length === 0) {
        return;
      }
      const nextDrafts: Readonly<Record<QuestionId, string>> = {
        ...committedRef.current.openDraftsById,
        [questionId]: trimmed,
      };
      committedRef.current = {
        ...committedRef.current,
        openDraftsById: nextDrafts,
      };
      setOpenDraftsById(nextDrafts);
      if (repository.saveOpenDrafts !== undefined) {
        await repository.saveOpenDrafts(nextDrafts);
      }
    },
    [repository]
  );

  const generateAndStageDrafts = useCallback(
    async (
      input: GenerateDraftsActionInput
    ): Promise<GenerateFromTextResult> => {
      const latest = committedRef.current;
      const allExistingPrompts = [
        ...bundledQuestions.map((q) => ({ id: q.id, prompt: q.prompt })),
        ...latest.customQuestions.map((q) => ({ id: q.id, prompt: q.prompt })),
        ...latest.importDrafts.map((d) => ({
          id: d.question.id,
          prompt: d.question.prompt,
        })),
      ];

      const result = await importGenerator.generateDrafts({
        ...input,
        existingPrompts: allExistingPrompts,
      });

      if (!result.ok) {
        return result;
      }

      const nowMs = clock.now().getTime();
      const nowIso = clock.now().toISOString();
      const stagedEntries: ImportedDraftQuestion[] = result.drafts.map(
        (q, index) => {
          const draftId = `staged-${nowMs}-${index + 1}`;
          return {
            draftId,
            createdAtIso: nowIso,
            question: {
              ...q,
              id: draftId,
            },
          };
        }
      );

      const nextImportDrafts = [
        ...stagedEntries,
        ...committedRef.current.importDrafts,
      ];
      committedRef.current = {
        ...committedRef.current,
        importDrafts: nextImportDrafts,
      };
      setImportDrafts(nextImportDrafts);

      if (repository.saveImportDrafts !== undefined) {
        await repository.saveImportDrafts(nextImportDrafts);
      }

      return result;
    },
    [bundledQuestions, importGenerator, clock, repository]
  );

  const updateImportDraft = useCallback(
    async (draftId: string, updatedQuestion: Question): Promise<boolean> => {
      const validated = validateSingleQuestion(updatedQuestion);
      if (!validated.ok) {
        return false;
      }

      const latest = committedRef.current;
      const nextImportDrafts = latest.importDrafts.map((entry) =>
        entry.draftId === draftId
          ? { ...entry, question: validated.value }
          : entry
      );
      committedRef.current = {
        ...latest,
        importDrafts: nextImportDrafts,
      };
      setImportDrafts(nextImportDrafts);

      if (repository.saveImportDrafts !== undefined) {
        await repository.saveImportDrafts(nextImportDrafts);
      }
      return true;
    },
    [repository]
  );

  const approveImportDraft = useCallback(
    async (draftId: string): Promise<Question | null> => {
      const latest = committedRef.current;
      const target = latest.importDrafts.find((d) => d.draftId === draftId);
      if (target === undefined) {
        return null;
      }

      const usedIds = new Set<string>([
        ...bundledQuestions.map((q) => q.id),
        ...latest.customQuestions.map((q) => q.id),
      ]);

      let suffix = latest.customQuestions.length + 1;
      let permanentId = `user-${clock.now().getTime()}-${suffix}`;
      while (usedIds.has(permanentId)) {
        suffix += 1;
        permanentId = `user-${clock.now().getTime()}-${suffix}`;
      }

      const approvedQuestion: Question = {
        ...target.question,
        id: permanentId,
      };

      const nextImportDrafts = latest.importDrafts.filter(
        (d) => d.draftId !== draftId
      );
      const nextCustomQuestions = [...latest.customQuestions, approvedQuestion];

      committedRef.current = {
        ...latest,
        importDrafts: nextImportDrafts,
        customQuestions: nextCustomQuestions,
      };
      setImportDrafts(nextImportDrafts);
      setCustomQuestions(nextCustomQuestions);

      await Promise.all([
        repository.saveImportDrafts !== undefined
          ? repository.saveImportDrafts(nextImportDrafts)
          : Promise.resolve(),
        repository.saveCustomQuestions !== undefined
          ? repository.saveCustomQuestions(nextCustomQuestions)
          : Promise.resolve(),
      ]);

      return approvedQuestion;
    },
    [bundledQuestions, clock, repository]
  );

  const discardImportDraft = useCallback(
    async (draftId: string): Promise<void> => {
      const latest = committedRef.current;
      const nextImportDrafts = latest.importDrafts.filter(
        (d) => d.draftId !== draftId
      );
      committedRef.current = {
        ...latest,
        importDrafts: nextImportDrafts,
      };
      setImportDrafts(nextImportDrafts);

      if (repository.saveImportDrafts !== undefined) {
        await repository.saveImportDrafts(nextImportDrafts);
      }
    },
    [repository]
  );

  const deleteCustomQuestion = useCallback(
    async (questionId: QuestionId): Promise<void> => {
      const latest = committedRef.current;
      const nextCustomQuestions = latest.customQuestions.filter(
        (q) => q.id !== questionId
      );
      committedRef.current = {
        ...latest,
        customQuestions: nextCustomQuestions,
      };
      setCustomQuestions(nextCustomQuestions);

      if (repository.saveCustomQuestions !== undefined) {
        await repository.saveCustomQuestions(nextCustomQuestions);
      }
    },
    [repository]
  );

  const recordAttempt = useCallback(
    async (input: RecordStudyAttemptInput): Promise<RecordStudyAttemptResult> => {
      const today = clock.today();
      const latest = committedRef.current;
      const allQuestions = [...bundledQuestions, ...latest.customQuestions];
      const currentActiveIds = buildActiveQuestionIds(
        allQuestions,
        latest.settings.selectedTopics
      );
      const beforeGoalStatus = getDailyGoalStatus({
        state: latest.streak,
        dailyGoal: latest.settings.dailyGoal,
        activeQuestionCount: currentActiveIds.size,
        validQuestionIds: currentActiveIds,
        clock,
      });

      const nextProgress = recordQuestionAttempt({
        questionId: input.questionId,
        previous: latest.progressById[input.questionId],
        passed: input.passed,
        isRetryInSession: input.isRetryInSession,
        today,
        openAnswer: input.openAnswer,
      });

      const nextProgressMap: Readonly<Record<QuestionId, QuestionProgress>> = {
        ...latest.progressById,
        [input.questionId]: nextProgress,
      };

      let nextDrafts = latest.openDraftsById;
      if (input.passed) {
        if (input.questionId in nextDrafts) {
          const rest = { ...nextDrafts };
          delete rest[input.questionId];
          nextDrafts = rest;
        }
      } else if (
        input.openAnswer !== undefined &&
        input.openAnswer.trim().length > 0
      ) {
        nextDrafts = {
          ...nextDrafts,
          [input.questionId]: input.openAnswer.trim(),
        };
      }

      let nextStreak = latest.streak;
      if (input.passed) {
        nextStreak = recordPassedQuestionForDay({
          state: latest.streak,
          questionId: input.questionId,
          dailyGoal: latest.settings.dailyGoal,
          activeQuestionCount: currentActiveIds.size,
          clock,
        });
      }

      committedRef.current = {
        ...latest,
        progressById: nextProgressMap,
        openDraftsById: nextDrafts,
        streak: nextStreak,
      };

      setProgressById(nextProgressMap);
      setOpenDraftsById(nextDrafts);
      if (input.passed) {
        setStreak(nextStreak);
      }

      await repository.saveProgress(nextProgressMap);
      if (nextDrafts !== latest.openDraftsById && repository.saveOpenDrafts !== undefined) {
        await repository.saveOpenDrafts(nextDrafts);
      }
      if (input.passed) {
        await repository.saveStreak(nextStreak);
      }

      const nextGoalStatus = getDailyGoalStatus({
        state: nextStreak,
        dailyGoal: latest.settings.dailyGoal,
        activeQuestionCount: currentActiveIds.size,
        validQuestionIds: currentActiveIds,
        clock,
      });

      if (
        !beforeGoalStatus.goalMetToday &&
        nextGoalStatus.goalMetToday &&
        latest.settings.reminders.enabled
      ) {
        const perm = await safeSyncReminders(latest.settings.reminders, true);
        if (perm !== null) {
          setReminderPermission(perm);
        }
      }

      return {
        nextProgress,
        nextStreak,
        nextGoalStatus,
      };
    },
    [clock, bundledQuestions, repository, safeSyncReminders]
  );

  const updateSettings = useCallback(
    async (nextSettings: UserSettings): Promise<void> => {
      const latest = committedRef.current;
      committedRef.current = {
        ...latest,
        settings: nextSettings,
      };
      setSettings(nextSettings);
      await repository.saveSettings(nextSettings);

      const allQuestions = [...bundledQuestions, ...latest.customQuestions];
      const nextActiveIds = buildActiveQuestionIds(
        allQuestions,
        nextSettings.selectedTopics
      );
      const nextGoalStatus = getDailyGoalStatus({
        state: latest.streak,
        dailyGoal: nextSettings.dailyGoal,
        activeQuestionCount: nextActiveIds.size,
        validQuestionIds: nextActiveIds,
        clock,
      });

      const perm = await safeSyncReminders(
        nextSettings.reminders,
        nextGoalStatus.goalMetToday
      );
      if (perm !== null) {
        setReminderPermission(perm);
      }
    },
    [repository, bundledQuestions, clock, safeSyncReminders]
  );

  const setRemindersEnabled = useCallback(
    async (enabled: boolean): Promise<ReminderPermissionState> => {
      const latest = committedRef.current;
      const allQuestions = [...bundledQuestions, ...latest.customQuestions];
      const currentActiveIds = buildActiveQuestionIds(
        allQuestions,
        latest.settings.selectedTopics
      );
      const currentGoalStatus = getDailyGoalStatus({
        state: latest.streak,
        dailyGoal: latest.settings.dailyGoal,
        activeQuestionCount: currentActiveIds.size,
        validQuestionIds: currentActiveIds,
        clock,
      });

      if (!enabled) {
        const disabledSettings: UserSettings = {
          ...latest.settings,
          reminders: {
            ...latest.settings.reminders,
            enabled: false,
          },
        };
        committedRef.current = {
          ...latest,
          settings: disabledSettings,
        };
        setSettings(disabledSettings);
        await repository.saveSettings(disabledSettings);
        const perm = await safeSyncReminders(
          disabledSettings.reminders,
          currentGoalStatus.goalMetToday
        );
        const resolvedPerm = perm ?? (await safeGetPermission());
        setReminderPermission(resolvedPerm);
        return resolvedPerm;
      }

      let perm: ReminderPermissionState = 'denied';
      try {
        perm = await reminderScheduler.requestPermission();
      } catch {
        perm = 'denied';
      }
      setReminderPermission(perm);

      const nextEnabled = perm === 'granted';
      const nextSettings: UserSettings = {
        ...latest.settings,
        reminders: {
          ...latest.settings.reminders,
          enabled: nextEnabled,
        },
      };
      committedRef.current = {
        ...latest,
        settings: nextSettings,
      };
      setSettings(nextSettings);
      await repository.saveSettings(nextSettings);

      await safeSyncReminders(
        nextSettings.reminders,
        currentGoalStatus.goalMetToday
      );

      return perm;
    },
    [
      bundledQuestions,
      clock,
      repository,
      reminderScheduler,
      safeSyncReminders,
      safeGetPermission,
    ]
  );

  const resetAllProgress = useCallback(async (): Promise<void> => {
    await repository.resetProgress();
    const freshStreak = createInitialStreakState(clock);
    const latest = committedRef.current;
    committedRef.current = {
      ...latest,
      progressById: {},
      openDraftsById: {},
      streak: freshStreak,
    };
    setProgressById({});
    setOpenDraftsById({});
    setStreak(freshStreak);
    setLastSessionSummary(null);

    if (latest.settings.reminders.enabled) {
      const perm = await safeSyncReminders(latest.settings.reminders, false);
      if (perm !== null) {
        setReminderPermission(perm);
      }
    }
  }, [repository, clock, safeSyncReminders]);

  const value = useMemo<StudyContextValue>(
    () => ({
      status,
      errorMessage,
      clock,
      questions,
      customQuestions,
      importDrafts,
      activeQuestions,
      eligibleDailyQuestions,
      failedQuestions,
      progressById,
      openDraftsById,
      streak,
      settings,
      dailyGoalStatus,
      lastSessionSummary,
      reminderPermission,
      reload,
      recordAttempt,
      saveOpenDraft,
      generateAndStageDrafts,
      updateImportDraft,
      approveImportDraft,
      discardImportDraft,
      deleteCustomQuestion,
      setLastSessionSummary,
      updateSettings,
      setRemindersEnabled,
      resetAllProgress,
    }),
    [
      status,
      errorMessage,
      clock,
      questions,
      customQuestions,
      importDrafts,
      activeQuestions,
      eligibleDailyQuestions,
      failedQuestions,
      progressById,
      openDraftsById,
      streak,
      settings,
      dailyGoalStatus,
      lastSessionSummary,
      reminderPermission,
      reload,
      recordAttempt,
      saveOpenDraft,
      generateAndStageDrafts,
      updateImportDraft,
      approveImportDraft,
      discardImportDraft,
      deleteCustomQuestion,
      updateSettings,
      setRemindersEnabled,
      resetAllProgress,
    ]
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (ctx === null) {
    throw new Error('useStudy must be used within a StudyProvider.');
  }
  return ctx;
}
