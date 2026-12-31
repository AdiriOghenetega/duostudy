import bundledQuestionsJson from '../../../assets/data/questions.json';
import { validateQuestionBank } from '../validator';

describe('validateQuestionBank', () => {
  it('validates the bundled assets/data/questions.json bank and preserves optional module numbers', () => {
    const result = validateQuestionBank(bundledQuestionsJson);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(`Expected valid bank, got: ${JSON.stringify(result.errors)}`);
    }

    expect(result.value.version).toBe(1);
    expect(result.value.questions.length).toBeGreaterThan(60);

    const withoutModule = result.value.questions.find((q) => q.id === 'mcq-001');
    expect(withoutModule).toBeDefined();
    expect(withoutModule?.module).toBeUndefined();

    const withModule = result.value.questions.find((q) => q.id === 'mcq-049');
    expect(withModule).toBeDefined();
    expect(withModule?.module).toBe(1);

    const withMaxModule = result.value.questions.find((q) => q.module === 60);
    expect(withMaxModule).toBeDefined();
    expect(withMaxModule?.module).toBe(60);
  });

  it('rejects non-object roots, invalid version, or non-array questions', () => {
    expect(validateQuestionBank(null).ok).toBe(false);
    expect(validateQuestionBank('invalid').ok).toBe(false);
    expect(validateQuestionBank({ version: 0, questions: [] }).ok).toBe(false);
    expect(validateQuestionBank({ version: 1, questions: 'nope' }).ok).toBe(false);
  });

  it('accepts an empty question array when version is valid', () => {
    const result = validateQuestionBank({ version: 1, questions: [] });

    expect(result).toEqual({
      ok: true,
      value: { version: 1, questions: [] },
    });
  });

  it('rejects duplicate question ids', () => {
    const result = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'dup-1',
          type: 'mcq',
          topic: 'caching',
          difficulty: 1,
          prompt: 'Question one?',
          options: ['A', 'B'],
          answerIndex: 0,
          hint: 'Hint 1',
          explanation: 'Explanation 1',
        },
        {
          id: 'dup-1',
          type: 'open',
          topic: 'caching',
          difficulty: 2,
          prompt: 'Question two?',
          checklist: ['Point A'],
          hint: 'Hint 2',
          explanation: 'Explanation 2',
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.message.toLowerCase().includes('duplicate'))).toBe(true);
    }
  });

  it('rejects mcq questions with answerIndex out of range or non-integer, or fewer than 2 options', () => {
    const outOfRangeHigh = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-bad-1',
          type: 'mcq',
          topic: 'caching',
          difficulty: 1,
          prompt: 'Prompt?',
          options: ['Only A', 'Only B'],
          answerIndex: 2,
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(outOfRangeHigh.ok).toBe(false);

    const outOfRangeNegative = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-bad-2',
          type: 'mcq',
          topic: 'caching',
          difficulty: 1,
          prompt: 'Prompt?',
          options: ['Only A', 'Only B'],
          answerIndex: -1,
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(outOfRangeNegative.ok).toBe(false);

    const floatAnswerIndex = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-bad-3',
          type: 'mcq',
          topic: 'caching',
          difficulty: 1,
          prompt: 'Prompt?',
          options: ['Only A', 'Only B'],
          answerIndex: 0.5,
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(floatAnswerIndex.ok).toBe(false);

    const tooFewOptions = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-bad-4',
          type: 'mcq',
          topic: 'caching',
          difficulty: 1,
          prompt: 'Prompt?',
          options: ['Single option'],
          answerIndex: 0,
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(tooFewOptions.ok).toBe(false);
  });

  it('rejects open questions without a non-empty checklist and rejects missing required base fields', () => {
    const emptyChecklist = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'open-bad-1',
          type: 'open',
          topic: 'design-chat',
          difficulty: 3,
          prompt: 'Design chat.',
          checklist: [],
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(emptyChecklist.ok).toBe(false);

    const blankPrompt = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'open-bad-2',
          type: 'open',
          topic: 'design-chat',
          difficulty: 3,
          prompt: '   ',
          checklist: ['WebSockets'],
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(blankPrompt.ok).toBe(false);

    const invalidDifficulty = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'open-bad-3',
          type: 'open',
          topic: 'design-chat',
          difficulty: 4,
          prompt: 'Design chat.',
          checklist: ['WebSockets'],
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(invalidDifficulty.ok).toBe(false);
  });

  it('validates optional module numbers strictly within integer range 1..60', () => {
    const makeWithModule = (moduleValue: unknown) =>
      validateQuestionBank({
        version: 1,
        questions: [
          {
            id: 'mcq-mod',
            type: 'mcq',
            topic: 'fundamentals',
            module: moduleValue,
            difficulty: 1,
            prompt: 'Prompt?',
            options: ['A', 'B'],
            answerIndex: 0,
            hint: 'Hint',
            explanation: 'Explanation',
          },
        ],
      });

    expect(makeWithModule(1).ok).toBe(true);
    expect(makeWithModule(60).ok).toBe(true);

    expect(makeWithModule(0).ok).toBe(false);
    expect(makeWithModule(61).ok).toBe(false);
    expect(makeWithModule(-5).ok).toBe(false);
    expect(makeWithModule(12.5).ok).toBe(false);
    expect(makeWithModule('10').ok).toBe(false);
  });

  it('preserves optional non-empty subtopic and rejects blank or non-string subtopic values', () => {
    const validWithSubtopic = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-sub-1',
          type: 'mcq',
          topic: 'databases',
          subtopic: 'indexes',
          difficulty: 2,
          prompt: 'Why use a composite index?',
          options: ['Prefix queries', 'Eliminate disk'],
          answerIndex: 0,
          hint: 'Leftmost prefix.',
          explanation: 'B+ tree orders by the leading index columns.',
        },
      ],
    });
    expect(validWithSubtopic.ok).toBe(true);
    if (validWithSubtopic.ok) {
      expect(validWithSubtopic.value.questions[0]?.subtopic).toBe('indexes');
    }

    const blankSubtopic = validateQuestionBank({
      version: 1,
      questions: [
        {
          id: 'mcq-sub-2',
          type: 'mcq',
          topic: 'databases',
          subtopic: '   ',
          difficulty: 2,
          prompt: 'Prompt?',
          options: ['A', 'B'],
          answerIndex: 0,
          hint: 'Hint',
          explanation: 'Explanation',
        },
      ],
    });
    expect(blankSubtopic.ok).toBe(false);
  });
});
