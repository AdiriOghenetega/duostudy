import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import appJson from '../../../../app.json';
import {
  createImportDraftGenerator,
  createInMemoryKvStore,
  createStudyRepository,
  STORAGE_KEYS,
} from '@/data';
import {
  formatLocalDate,
  type Clock,
  type Question,
  type ValidationResult,
} from '@/domain';
import { SettingsScreen } from '@/features/settings';
import { StudyProvider } from '@/features/study';

import { ImportScreen } from '../import-screen';

const TEST_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const fixedClock: Clock = {
  now: () => new Date(2026, 11, 31, 12, 0, 0),
  today: () => formatLocalDate(new Date(2026, 11, 31, 12, 0, 0)),
};

const initialBank: ValidationResult = {
  ok: true,
  value: {
    version: 1,
    questions: [
      {
        id: 'base-1',
        type: 'mcq',
        topic: 'caching',
        difficulty: 1,
        prompt: 'What does an LRU cache evict first?',
        options: ['Newest key', 'Least recently used key'],
        answerIndex: 1,
        hint: 'Recency.',
        explanation: 'LRU evicts the item unused for the longest time.',
      },
    ] satisfies readonly Question[],
  },
};

const PASTED_NOTES =
  'Read replicas scale read throughput asynchronously, which introduces replication lag. Read-your-writes consistency routes a user to the leader shortly after they write.';

describe('ImportScreen and stateless draft generation flow', () => {
  it('stages generated drafts outside the study pool until edited/approved, persists approved custom questions, and discards unwanted drafts', async () => {
    const store = createInMemoryKvStore();
    const repository = createStudyRepository({ store, clock: fixedClock });

    const mockFetch = jest.fn(async (): Promise<Response> => {
      return new Response(
        JSON.stringify({
          drafts: [
            {
              id: 'srv-1',
              type: 'mcq',
              topic: 'replication',
              difficulty: 2,
              prompt: 'How do you guarantee read-your-writes with async replicas?',
              options: [
                'Route the author’s reads to the leader briefly after a write',
                'Disable leader writes',
              ],
              answerIndex: 0,
              hint: 'Read from the source of truth right after mutating.',
              explanation:
                'Reading from the leader for recently modified data avoids stale follower lag.',
            },
            {
              id: 'srv-2',
              type: 'open',
              topic: 'replication',
              difficulty: 2,
              prompt: 'Explain replication lag trade-offs on read replicas.',
              checklist: [
                'Higher read throughput',
                'Stale reads window',
                'Read-your-writes mitigation',
              ],
              hint: 'Throughput vs freshness.',
              explanation:
                'Async followers absorb read load at the cost of temporary staleness.',
            },
          ],
        }),
        { status: 200 }
      );
    });

    const generator = createImportDraftGenerator({
      apiUrl: 'https://duostudy-import.example.workers.dev',
      fetchFn: mockFetch,
    });

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          importGenerator={generator}
          clock={fixedClock}
          bankResult={initialBank}>
          <ImportScreen />
          <SettingsScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Active pool: 1 question')).toBeTruthy();
    });

    // Paste study text & generate
    await fireEvent.changeText(
      screen.getByLabelText('Paste study notes'),
      PASTED_NOTES
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Generate draft questions' })
    );

    await waitFor(() => {
      expect(screen.getByText('Pending Approval (2)')).toBeTruthy();
    });

    // Active study pool is STILL 1 question before approval!
    expect(screen.getByText('Active pool: 1 question')).toBeTruthy();

    // Edit first draft prompt before approving
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Edit draft How do you guarantee read-your-writes with async replicas?',
      })
    );
    await fireEvent.changeText(
      screen.getByLabelText('Edit draft prompt'),
      'How can an app guarantee read-your-writes consistency with async replicas?'
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Save draft edits' })
    );

    // Approve first draft -> enters active study pool (now 2 questions) and persists to custom_questions
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Approve draft How can an app guarantee read-your-writes consistency with async replicas?',
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Active pool: 2 questions')).toBeTruthy();
    });
    expect(screen.getByText('Pending Approval (1)')).toBeTruthy();
    expect(screen.getByText('Approved Imported Questions (1)')).toBeTruthy();

    const savedCustomRaw = await store.getItem(STORAGE_KEYS.customQuestions);
    expect(savedCustomRaw).toContain('read-your-writes consistency');

    // Discard second draft
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Discard draft Explain replication lag trade-offs on read replicas.',
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Pending Approval (0)')).toBeTruthy();
    });
  });

  it('preserves pasted text and renders an accessible error banner when offline', async () => {
    const repository = createStudyRepository({
      store: createInMemoryKvStore(),
      clock: fixedClock,
    });
    const offlineGenerator = createImportDraftGenerator({
      apiUrl: 'https://duostudy-import.example.workers.dev',
      fetchFn: jest.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    });

    await render(
      <SafeAreaProvider initialMetrics={TEST_SAFE_AREA_METRICS}>
        <StudyProvider
          repository={repository}
          importGenerator={offlineGenerator}
          clock={fixedClock}
          bankResult={initialBank}>
          <ImportScreen />
        </StudyProvider>
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Pending Approval (0)')).toBeTruthy();
    });

    const input = screen.getByLabelText('Paste study notes');
    await fireEvent.changeText(input, PASTED_NOTES);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Generate draft questions' })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Could not reach the draft generation service/)
      ).toBeTruthy();
    });
    // Pasted text is preserved so the learner never loses their notes
    expect(screen.getByLabelText('Paste study notes').props.value).toBe(
      PASTED_NOTES
    );
  });

  it('contains no LLM API key or secret in app.json', () => {
    const serializedConfig = JSON.stringify(appJson);
    expect(serializedConfig).not.toMatch(/GEMINI_API_KEY|API_KEY|SECRET/i);
  });
});
