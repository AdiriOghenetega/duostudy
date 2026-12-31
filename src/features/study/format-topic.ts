import type { Difficulty, TopicId } from '@/domain';

const UPPERCASE_WORDS = new Set(['api', 'cdn', 'dns', 'sql', 'url']);
const LOWERCASE_CONJUNCTIONS = new Set(['and']);

export function formatTopicLabel(topic: TopicId): string {
  return topic
    .split('-')
    .filter((part) => part.length > 0)
    .map((part, idx) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_WORDS.has(lower)) {
        return lower.toUpperCase();
      }
      if (idx > 0 && LOWERCASE_CONJUNCTIONS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function formatDifficultyLabel(difficulty: Difficulty): string {
  if (difficulty === 1) return 'Foundation';
  if (difficulty === 2) return 'Core';
  return 'Advanced';
}
