import {
  computePromptSimilarity,
  findDuplicatePrompts,
  normalizePromptForComparison,
} from '../duplicate-detector';

describe('duplicate-detector', () => {
  it('normalizes casing, punctuation, and stop words consistently', () => {
    expect(
      normalizePromptForComparison('What is the main risk of asynchronous replication?!')
    ).toBe(
      normalizePromptForComparison('what is main risk of asynchronous replication')
    );
  });

  it('flags exact and high-overlap reworded duplicate prompts while allowing distinct questions on the same topic', () => {
    const existing = [
      {
        id: 'mcq-001',
        prompt: 'What is the difference between p50 and p99 latency?',
      },
      {
        id: 'mcq-008',
        prompt: 'In cache-aside, what does the application do on a cache miss?',
      },
    ];

    const candidates = [
      {
        id: 'cand-exact',
        prompt: 'What is the difference between p50 and p99 latency?',
      },
      {
        id: 'cand-near',
        prompt: 'In a cache-aside pattern, what should the application do on a cache miss?',
      },
      {
        id: 'cand-distinct',
        prompt: 'Why add random jitter to cache TTLs across hot keys?',
      },
    ];

    const matches = findDuplicatePrompts(candidates, existing);
    expect(matches.map((m) => m.candidateId)).toEqual(['cand-exact', 'cand-near']);
    expect(matches[0]?.matchedId).toBe('mcq-001');
    expect(matches[1]?.matchedId).toBe('mcq-008');

    expect(
      computePromptSimilarity(
        'Why add random jitter to cache TTLs?',
        'In cache-aside, what does the application do on a cache miss?'
      )
    ).toBeLessThan(0.5);
  });
});
