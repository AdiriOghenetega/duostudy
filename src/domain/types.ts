import type { CanonicalTopicId } from './topics';

export type QuestionId = string;
export type TopicId = string;
export type Difficulty = 1 | 2 | 3;

/** Local calendar date in 'YYYY-MM-DD' using device local timezone. */
export type LocalDateString = `${number}-${number}-${number}`;

/** 24-hour local wall-clock time 'HH:mm' (00:00 - 23:59). */
export type TimeOfDay = `${number}:${number}`;

export interface BaseQuestion {
  readonly id: QuestionId;
  readonly topic: TopicId;
  readonly subtopic?: string; // preserves legacy or fine-grained subtopic slug
  readonly module?: number; // optional integer, 1 <= module <= 60
  readonly difficulty: Difficulty;
  readonly prompt: string;
  readonly hint: string;
  readonly explanation: string;
  readonly sourceUrl?: string;
}

export type SourceVerificationStatus = 'verified' | 'unverified';

export type DraftBatchQuestion = Question & {
  readonly topic: CanonicalTopicId;
  readonly sourceUrl: string;
  readonly sourceStatus: SourceVerificationStatus;
  readonly sourceNote?: string;
};

export interface DraftQuestionBatch {
  readonly batchId: string;
  readonly topic: CanonicalTopicId;
  readonly status: 'draft' | 'approved';
  readonly questions: readonly DraftBatchQuestion[];
}

export interface ImportedDraftQuestion {
  readonly draftId: string;
  readonly createdAtIso: string;
  readonly question: Question;
}

export interface McqQuestion extends BaseQuestion {
  readonly type: 'mcq';
  readonly options: readonly string[]; // length >= 2
  readonly answerIndex: number; // integer, 0 <= answerIndex < options.length
}

export interface OpenQuestion extends BaseQuestion {
  readonly type: 'open';
  readonly checklist: readonly string[]; // length >= 1
}

export type Question = McqQuestion | OpenQuestion;

export interface QuestionBank {
  readonly version: number;
  readonly questions: readonly Question[];
}

/** Box 0 = failed / due today; Boxes 1..5 = 1, 3, 7, 14, 30 day intervals. */
export type LeitnerBox = 0 | 1 | 2 | 3 | 4 | 5;

export interface QuestionProgress {
  readonly questionId: QuestionId;
  readonly box: LeitnerBox;
  readonly dueDate: LocalDateString;
  readonly lastReviewedDate: LocalDateString;
  readonly attempts: number;
  readonly failures: number;
  readonly lastOpenAnswer?: string;
}

export interface DailyStreakState {
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly lastGoalMetDate: LocalDateString | null;
  readonly todayDate: LocalDateString;
  readonly passedTodayIds: readonly QuestionId[];
}

export interface ReminderSettings {
  readonly enabled: boolean;
  readonly dailyTime: TimeOfDay; // default '09:00'
  readonly nudgeTime: TimeOfDay; // default '20:00'
}

export interface UserSettings {
  readonly dailyGoal: number; // integer 1..50, default 5
  readonly selectedTopics: readonly TopicId[]; // empty array = all topics enabled
  readonly reminders: ReminderSettings;
}

export type SessionMode = 'daily' | 'failed';

export interface SessionSummary {
  readonly mode: SessionMode;
  readonly totalQuestions: number;
  readonly passedFirstTryCount: number;
  readonly retriedCount: number;
  readonly completedCount: number;
  readonly goalMetToday: boolean;
  readonly currentStreak: number;
}

/** Injected clock port so domain logic and tests control date/time deterministically. */
export interface Clock {
  now(): Date;
  today(): LocalDateString;
}

/** Storage port implemented by src/data/study-repository.ts. */
export interface StudyRepository {
  loadState(): Promise<PersistedStudyState>;
  saveProgress(progress: Readonly<Record<QuestionId, QuestionProgress>>): Promise<void>;
  saveStreak(streak: DailyStreakState): Promise<void>;
  saveSettings(settings: UserSettings): Promise<void>;
  saveOpenDrafts?(drafts: Readonly<Record<QuestionId, string>>): Promise<void>;
  saveImportDrafts?(drafts: readonly ImportedDraftQuestion[]): Promise<void>;
  saveCustomQuestions?(questions: readonly Question[]): Promise<void>;
  resetProgress(): Promise<void>;
}

export interface PersistedStudyState {
  readonly schemaVersion: 1;
  readonly progressById: Readonly<Record<QuestionId, QuestionProgress>>;
  readonly streak: DailyStreakState;
  readonly settings: UserSettings;
  readonly openDraftsById?: Readonly<Record<QuestionId, string>>;
  readonly importDrafts?: readonly ImportedDraftQuestion[];
  readonly customQuestions?: readonly Question[];
}
