import { fireEvent, render, screen } from '@testing-library/react-native';

import type { McqQuestion } from '@/domain';

import { McqCard } from '../components/mcq-card';

const sampleMcq: McqQuestion = {
  id: 'mcq-test-1',
  type: 'mcq',
  topic: 'load-balancing',
  module: 12,
  difficulty: 2,
  prompt: 'What can a Layer 7 load balancer do that Layer 4 cannot?',
  options: [
    'Forward TCP packets',
    'Route by HTTP path or header',
    'Spread traffic across hosts',
    'Run health checks',
  ],
  answerIndex: 1,
  hint: 'Think about which OSI layer understands HTTP.',
  explanation: 'Layer 7 terminates and inspects HTTP requests; Layer 4 sees IP and port.',
};

describe('McqCard', () => {
  it('supports optional hint reveal, picking the right option, seeing explanation and Read more panel', async () => {
    const onSubmitAnswer = jest.fn(async () => {});
    const onNext = jest.fn();

    await render(
      <McqCard
        question={sampleMcq}
        isRetry={false}
        isLastInQueue={false}
        onSubmitAnswer={onSubmitAnswer}
        onNext={onNext}
      />
    );

    expect(screen.getByText(sampleMcq.prompt)).toBeTruthy();

    // Submit starts disabled before picking an option
    const submitButton = screen.getByRole('button', { name: 'Submit Answer' });
    expect(submitButton.props.accessibilityState?.disabled).toBe(true);

    // Reveal optional hint
    expect(screen.queryByText(`Hint: ${sampleMcq.hint}`)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show hint' }));
    expect(screen.getByText(`Hint: ${sampleMcq.hint}`)).toBeTruthy();

    // Pick correct option and submit
    await fireEvent.press(
      screen.getByRole('radio', { name: 'Route by HTTP path or header' })
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Answer' }));

    expect(onSubmitAnswer).toHaveBeenCalledWith({ passed: true });
    expect(screen.getByText('Correct')).toBeTruthy();
    expect(screen.getByText(sampleMcq.explanation)).toBeTruthy();

    // Toggle "Read more" panel after answering
    await fireEvent.press(screen.getByRole('button', { name: 'Read more' }));
    expect(screen.getByLabelText('Read more panel')).toBeTruthy();
    expect(screen.getByText(/Module 12/)).toBeTruthy();

    // Advance
    await fireEvent.press(screen.getByRole('button', { name: 'Next Question' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('reports a failed attempt and retry notice when a wrong option is submitted', async () => {
    const onSubmitAnswer = jest.fn(async () => {});

    await render(
      <McqCard
        question={sampleMcq}
        isRetry={false}
        isLastInQueue={true}
        onSubmitAnswer={onSubmitAnswer}
        onNext={() => {}}
      />
    );

    await fireEvent.press(screen.getByRole('radio', { name: 'Forward TCP packets' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Answer' }));

    expect(onSubmitAnswer).toHaveBeenCalledWith({ passed: false });
    expect(
      screen.getByText('Not quite — returns later in this session')
    ).toBeTruthy();
    expect(screen.getByText(sampleMcq.explanation)).toBeTruthy();
  });
});
