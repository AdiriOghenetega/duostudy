import { fireEvent, render, screen } from '@testing-library/react-native';

import type { OpenQuestion } from '@/domain';

import { OpenQuestionCard } from '../components/open-question-card';

const sampleOpen: OpenQuestion = {
  id: 'open-test-1',
  type: 'open',
  topic: 'design-url-shortener',
  difficulty: 2,
  prompt: 'Design a URL shortener.',
  hint: 'Reads far outnumber writes.',
  checklist: [
    'Clarify custom links, expiry and analytics',
    'Estimate reads and writes',
    'Unique short code generation and collisions',
    'Key-value lookup plus cache',
    '301 versus 302 and its effect on analytics',
  ],
  explanation:
    'Cover requirements, capacity estimates, ID/base62 generation, KV + cache reads, and 301 vs 302 trade-offs.',
};

describe('OpenQuestionCard', () => {
  it('saves a typed/dictated answer, reveals checklist, and passes when >= 70% (4 of 5) items are ticked', async () => {
    const onSubmitSelfGrade = jest.fn(async () => {});
    const onNext = jest.fn();

    await render(
      <OpenQuestionCard
        question={sampleOpen}
        isRetry={false}
        isLastInQueue={false}
        onSubmitSelfGrade={onSubmitSelfGrade}
        onNext={onNext}
      />
    );

    const saveButton = screen.getByRole('button', { name: 'Save Answer' });
    expect(saveButton.props.accessibilityState?.disabled).toBe(true);

    const input = screen.getByLabelText('Your system design answer');
    await fireEvent.changeText(
      input,
      'Use Snowflake + Base62 IDs, KV store with Redis cache, and 302 redirects when analytics are needed.'
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Save Answer' }));

    // Checklist is now revealed alongside the saved answer
    expect(screen.getByText('Self-Grade Checklist (70% to pass)')).toBeTruthy();
    expect(
      screen.getByText(
        'Use Snowflake + Base62 IDs, KV store with Redis cache, and 302 redirects when analytics are needed.'
      )
    ).toBeTruthy();

    // Tick 4 of 5 items (80% >= 70%)
    for (const item of sampleOpen.checklist.slice(0, 4)) {
      await fireEvent.press(screen.getByRole('checkbox', { name: item }));
    }
    expect(screen.getByText('Covered 4 of 5 (80%)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Submit Self-Grade' }));

    expect(onSubmitSelfGrade).toHaveBeenCalledWith({
      passed: true,
      openAnswer:
        'Use Snowflake + Base62 IDs, KV store with Redis cache, and 302 redirects when analytics are needed.',
    });
    expect(screen.getByText('Correct')).toBeTruthy();
    expect(screen.getByText(sampleOpen.explanation)).toBeTruthy();

    // Open Read more panel and verify missed item is highlighted for review
    await fireEvent.press(screen.getByRole('button', { name: 'Read more' }));
    expect(screen.getByText('Points to Revisit')).toBeTruthy();
    expect(
      screen.getByText('• 301 versus 302 and its effect on analytics')
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Next Question' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('counts < 70% checklist coverage (3 of 5 = 60%) as a failed attempt requiring retry', async () => {
    const onSubmitSelfGrade = jest.fn(async () => {});

    await render(
      <OpenQuestionCard
        question={sampleOpen}
        isRetry={false}
        isLastInQueue={true}
        onSubmitSelfGrade={onSubmitSelfGrade}
        onNext={() => {}}
      />
    );

    await fireEvent.changeText(
      screen.getByLabelText('Your system design answer'),
      'Short draft covering only basics.'
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save Answer' }));

    // Tick 3 of 5 items (60% < 70%)
    for (const item of sampleOpen.checklist.slice(0, 3)) {
      await fireEvent.press(screen.getByRole('checkbox', { name: item }));
    }
    expect(screen.getByText('Covered 3 of 5 (60%)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Submit Self-Grade' }));

    expect(onSubmitSelfGrade).toHaveBeenCalledWith({
      passed: false,
      openAnswer: 'Short draft covering only basics.',
    });
    expect(
      screen.getByText('Below 70% — returns later in this session')
    ).toBeTruthy();
  });

  it('regression: persists draft immediately on Save Answer, keeps dirty flag true during self-grading, and pre-populates initialDraft on retry', async () => {
    const onSaveDraft = jest.fn(async () => {});
    const onDraftDirtyChange = jest.fn();
    const onSubmitSelfGrade = jest.fn(async () => {});

    await render(
      <OpenQuestionCard
        question={sampleOpen}
        initialDraft="Prior attempt: Base62 short keys + Redis cache."
        isRetry
        isLastInQueue
        onSaveDraft={onSaveDraft}
        onDraftDirtyChange={onDraftDirtyChange}
        onSubmitSelfGrade={onSubmitSelfGrade}
        onNext={() => {}}
      />
    );

    // Pre-populated with prior retry draft
    const input = screen.getByLabelText('Your system design answer');
    expect(input.props.value).toBe(
      'Prior attempt: Base62 short keys + Redis cache.'
    );

    await fireEvent.changeText(
      input,
      'Refined attempt: Base62 + KV store + Redis cache + 302 analytics.'
    );
    expect(onDraftDirtyChange).toHaveBeenLastCalledWith(true);

    // Saving answer persists draft immediately AND keeps dirty=true while checklist grading is unfinished
    await fireEvent.press(screen.getByRole('button', { name: 'Save Answer' }));
    expect(onSaveDraft).toHaveBeenCalledWith(
      'Refined attempt: Base62 + KV store + Redis cache + 302 analytics.'
    );
    expect(onDraftDirtyChange).not.toHaveBeenLastCalledWith(false);

    // Only after self-grade submission does dirty become false
    for (const item of sampleOpen.checklist.slice(0, 4)) {
      await fireEvent.press(screen.getByRole('checkbox', { name: item }));
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Self-Grade' }));
    expect(onDraftDirtyChange).toHaveBeenLastCalledWith(false);
  });
});
