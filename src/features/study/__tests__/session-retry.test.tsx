import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { Alert, BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createInMemoryKvStore, createStudyRepository } from '@/data';
import {
  formatLocalDate,
  type Clock,
  type Question,
  type ValidationResult,
} from '@/domain';

import { HomeScreen } from '../home-screen';
import { SessionScreen } from '../session-screen';
import { StudyProvider } from '../study-context';
import { SummaryScreen } from '../summary-screen';

const TEST_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const fixedClock: Clock = {
  now: () => new Date(2026, 11, 31, 9, 30, 0),
  today: () => formatLocalDate(new Date(2026, 11, 31, 9, 30, 0)),
};

const twoQuestionBank: readonly Question[] = [
  {
    id: 'mcq-1',
    type: 'mcq',
    topic: 'caching',
    difficulty: 1,
    prompt: 'What does an LRU cache evict first?',
    options: ['Newest key', 'Least recently used key'],
    answerIndex: 1,
    hint: 'Recency.',
    explanation: 'LRU evicts the item unused for the longest time.',
  },
  {
    id: 'open-1',
    type: 'open',
    topic: 'design-rate-limiter',
    difficulty: 2,
    prompt: 'Design an API rate limiter.',
    hint: 'Where is the counter stored?',
    checklist: ['Key selection', 'Token bucket', 'Redis atomic Lua', '429 headers'],
    explanation: 'Use token bucket in Redis with atomic counters and 429 Retry-After.',
  },
];

function TestProviders({
  children,
  bankResult,
}: {
  readonly children: ReactNode;
  readonly bankResult: ValidationResult;
}) {
  const [repository] = useState(() =>
    createStudyRepository({
      store: createInMemoryKvStore(),
      clock: fixedClock,
    })
  );

  return (
    <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
      <StudyProvider
        repository={repository}
        clock={fixedClock}
        bankResult={bankResult}>
        {children}
      </StudyProvider>
    </SafeAreaProvider>
  );
}

function MiniStudyFlowHarness() {
  const [route, setRoute] = useState<'home' | 'session' | 'summary'>('home');

  if (route === 'session') {
    return (
      <SessionScreen
        mode="daily"
        onSessionComplete={() => setRoute('summary')}
        onExitSession={() => setRoute('home')}
      />
    );
  }
  if (route === 'summary') {
    return (
      <SummaryScreen
        onBackHome={() => setRoute('home')}
        onPracticeMore={() => setRoute('session')}
      />
    );
  }
  return <HomeScreen onStartSession={() => setRoute('session')} />;
}

describe('Session retry flow and Home/Summary states', () => {
  it('re-queues a failed question in the same session, completes after retry pass, updates streak, and enables Review failed on Home', async () => {
    const validBank: ValidationResult = {
      ok: true,
      value: { version: 1, questions: twoQuestionBank },
    };

    await render(
      <TestProviders bankResult={validBank}>
        <MiniStudyFlowHarness />
      </TestProviders>
    );

    // Wait for Home screen to finish loading persisted state
    await waitFor(() => {
      expect(screen.getByText('0 / 2')).toBeTruthy();
    });

    expect(
      screen.getByRole('button', { name: 'Review failed questions, 0 due' }).props
        .accessibilityState?.disabled
    ).toBe(true);

    // Start session
    await fireEvent.press(
      screen.getByRole('button', { name: 'Start daily study session' })
    );

    // Question 1 (mcq-1): answer WRONG on first try
    expect(screen.getByText('What does an LRU cache evict first?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Newest key' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Answer' }));
    expect(
      screen.getByText('Not quite — returns later in this session')
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next Question' }));

    // Question 2 (open-1): pass with 3/4 = 75% (>= 70%)
    expect(screen.getByText('Design an API rate limiter.')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Your system design answer'),
      'Token bucket per user key in Redis using atomic Lua script returning 429.'
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save Answer' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Key selection' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Token bucket' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Redis atomic Lua' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Self-Grade' }));
    expect(screen.getByText('Correct')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next Question' }));

    // Question 1 (mcq-1) returns at the end of the session with "Retry" badge
    expect(screen.getByText('What does an LRU cache evict first?')).toBeTruthy();
    expect(screen.getByText('Retry')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('radio', { name: 'Least recently used key' })
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Answer' }));
    expect(screen.getByText('Passed on retry')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Finish Session' }));

    // Summary screen shows session stats & goal reached
    expect(screen.getByText('Session Complete')).toBeTruthy();
    expect(screen.getByText('2 / 2 questions today')).toBeTruthy();
    expect(screen.getByText('Current streak: 1 day')).toBeTruthy();

    // Return Home: goal is met, streak is 1 day, and mcq-1 is eligible under Review failed (1)
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Home' }));
    expect(screen.getByText('Goal met')).toBeTruthy();
    const reviewFailedBtn = screen.getByRole('button', {
      name: 'Review failed questions, 1 due',
    });
    expect(reviewFailedBtn.props.accessibilityState?.disabled).toBe(false);
  });

  it('renders empty and error states cleanly on Home', async () => {
    const emptyBank: ValidationResult = {
      ok: true,
      value: { version: 1, questions: [] },
    };

    const { unmount } = await render(
      <TestProviders bankResult={emptyBank}>
        <HomeScreen />
      </TestProviders>
    );

    await waitFor(() => {
      expect(screen.getByText('No questions available')).toBeTruthy();
    });
    expect(
      screen.getByRole('button', { name: 'Start daily study session' }).props
        .accessibilityState?.disabled
    ).toBe(true);

    await unmount();

    const invalidBank: ValidationResult = {
      ok: false,
      errors: [{ path: '$.questions[0].id', message: 'Duplicate question id "x".' }],
    };

    await render(
      <TestProviders bankResult={invalidBank}>
        <HomeScreen />
      </TestProviders>
    );

    await waitFor(() => {
      expect(screen.getByText('Could not load study data')).toBeTruthy();
    });
    expect(screen.getByText(/Duplicate question id/)).toBeTruthy();
  });

  it('regression: saves study progress and completes session even if OS notification scheduler throws on goal completion', async () => {
    const store = createInMemoryKvStore({
      'duostudy.v1.settings': JSON.stringify({
        dailyGoal: 1,
        selectedTopics: [],
        reminders: { enabled: true, dailyTime: '09:00', nudgeTime: '20:00' },
      }),
    });
    const repository = createStudyRepository({ store, clock: fixedClock });
    const throwingScheduler = {
      getPermissionStatus: async () => 'granted' as const,
      requestPermission: async () => 'granted' as const,
      syncSchedule: jest.fn(async () => {
        throw new Error('Android AlarmManager limit exceeded');
      }),
      cancelTodayNudge: jest.fn(async () => {
        throw new Error('Android AlarmManager error');
      }),
    };

    const singleMcqBank: ValidationResult = {
      ok: true,
      value: { version: 1, questions: [twoQuestionBank[0]!] },
    };

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          reminderScheduler={throwingScheduler}
          clock={fixedClock}
          bankResult={singleMcqBank}>
          <MiniStudyFlowHarness />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('0 / 1')).toBeTruthy();
    });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Start daily study session' })
    );
    await fireEvent.press(
      screen.getByRole('radio', { name: 'Least recently used key' })
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Answer' }));

    await waitFor(() => {
      expect(screen.getByText('Correct')).toBeTruthy();
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Finish Session' }));
    expect(screen.getByText('Session Complete')).toBeTruthy();
    expect(screen.getByText('Current streak: 1 day')).toBeTruthy();
  });

  it('regression: prompts before exiting Session (via Exit button or hardware back) while an open answer is saved in checklist self-grading stage', async () => {
    const capturedBackHandlers: (() => boolean | null | undefined)[] = [];
    const backSubSpy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_eventName, handler) => {
        const invoke = () => (handler as () => boolean | null | undefined)();
        capturedBackHandlers.push(invoke);
        return {
          remove: () => {
            const idx = capturedBackHandlers.indexOf(invoke);
            if (idx >= 0) {
              capturedBackHandlers.splice(idx, 1);
            }
          },
        };
      });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const openOnlyBank: ValidationResult = {
      ok: true,
      value: { version: 1, questions: [twoQuestionBank[1]!] },
    };

    await render(
      <TestProviders bankResult={openOnlyBank}>
        <MiniStudyFlowHarness />
      </TestProviders>
    );

    await waitFor(() => {
      expect(screen.getByText('0 / 1')).toBeTruthy();
    });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Start daily study session' })
    );
    await fireEvent.changeText(
      screen.getByLabelText('Your system design answer'),
      'Token bucket rate limiter in Redis with Lua script.'
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save Answer' }));

    // 1. Hardware back intercepts navigation and prompts discard alert
    expect(capturedBackHandlers).toHaveLength(1);
    expect(capturedBackHandlers[0]?.()).toBe(true);
    expect(alertSpy).toHaveBeenCalledTimes(1);

    // 2. Pressing Exit button also prompts rather than silently discarding
    await fireEvent.press(screen.getByRole('button', { name: 'Exit session' }));
    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(alertSpy).toHaveBeenLastCalledWith(
      'Discard unfinished response?',
      expect.any(String),
      expect.any(Array)
    );
    alertSpy.mockRestore();
    backSubSpy.mockRestore();
  });
});
