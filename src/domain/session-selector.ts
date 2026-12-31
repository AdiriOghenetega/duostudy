import type {
  LocalDateString,
  Question,
  QuestionId,
  QuestionProgress,
  SessionMode,
  TopicId,
} from './types';

export interface SelectSessionParams {
  readonly questions: readonly Question[];
  readonly progressById: Readonly<Record<QuestionId, QuestionProgress>>;
  readonly today: LocalDateString;
  readonly limit: number;
  readonly selectedTopics?: readonly TopicId[];
  readonly mode?: SessionMode;
}

/**
 * Interleaves questions across topics in round-robin order while avoiding back-to-back
 * repeats of the same topic whenever another topic still has items remaining.
 */
function interleaveByTopic(
  items: readonly Question[],
  initialLastTopic: TopicId | null
): { readonly ordered: readonly Question[]; readonly lastTopic: TopicId | null } {
  if (items.length <= 1) {
    return {
      ordered: items,
      lastTopic: items[items.length - 1]?.topic ?? initialLastTopic,
    };
  }

  const topicOrder: TopicId[] = [];
  const queuesByTopic = new Map<TopicId, Question[]>();

  for (const item of items) {
    const existing = queuesByTopic.get(item.topic);
    if (existing !== undefined) {
      existing.push(item);
    } else {
      topicOrder.push(item.topic);
      queuesByTopic.set(item.topic, [item]);
    }
  }

  const ordered: Question[] = [];
  let lastTopic = initialLastTopic;
  let cursor = 0;

  while (ordered.length < items.length) {
    let pickedIndex: number | null = null;
    let fallbackIndex: number | null = null;

    for (let offset = 0; offset < topicOrder.length; offset += 1) {
      const idx = (cursor + offset) % topicOrder.length;
      const topic = topicOrder[idx];
      if (topic === undefined) continue;
      const queue = queuesByTopic.get(topic);
      if (queue === undefined || queue.length === 0) continue;

      if (fallbackIndex === null) {
        fallbackIndex = idx;
      }
      if (topic !== lastTopic) {
        pickedIndex = idx;
        break;
      }
    }

    const chosenIdx = pickedIndex ?? fallbackIndex;
    if (chosenIdx === null) {
      break;
    }

    const chosenTopic = topicOrder[chosenIdx];
    const chosenQueue = chosenTopic !== undefined ? queuesByTopic.get(chosenTopic) : undefined;
    const nextQuestion = chosenQueue?.shift();
    if (nextQuestion !== undefined) {
      ordered.push(nextQuestion);
      lastTopic = nextQuestion.topic;
    }
    cursor = (chosenIdx + 1) % topicOrder.length;
  }

  return { ordered, lastTopic };
}

/**
 * Selects up to `limit` unique questions for a study session:
 * 1. Due failures (`box === 0 && dueDate <= today`)
 * 2. Due scheduled reviews (`box >= 1 && dueDate <= today`, oldest dueDate first)
 * 3. Unseen new questions (`progress === undefined`)
 * Within each bucket, topics are interleaved so one topic does not monopolize the session.
 */
export function selectSessionQuestions(params: SelectSessionParams): readonly Question[] {
  const {
    questions,
    progressById,
    today,
    limit,
    selectedTopics = [],
    mode = 'daily',
  } = params;

  const normalizedLimit = Math.floor(limit);
  if (normalizedLimit <= 0 || questions.length === 0) {
    return [];
  }

  const hasTopicFilter = selectedTopics.length > 0;
  const topicSet = hasTopicFilter ? new Set(selectedTopics) : null;

  const filtered =
    topicSet === null ? questions : questions.filter((q) => topicSet.has(q.topic));

  if (filtered.length === 0) {
    return [];
  }

  const dueFailures: Question[] = [];
  const dueReviews: { readonly question: Question; readonly progress: QuestionProgress }[] = [];
  const newQuestions: Question[] = [];

  for (const question of filtered) {
    const progress = progressById[question.id];
    if (progress === undefined) {
      newQuestions.push(question);
    } else if (progress.dueDate <= today) {
      if (progress.box === 0) {
        dueFailures.push(question);
      } else {
        dueReviews.push({ question, progress });
      }
    }
  }

  if (mode === 'failed') {
    const { ordered } = interleaveByTopic(dueFailures, null);
    return ordered.slice(0, normalizedLimit);
  }

  dueReviews.sort((a, b) => {
    if (a.progress.dueDate !== b.progress.dueDate) {
      return a.progress.dueDate < b.progress.dueDate ? -1 : 1;
    }
    return a.progress.box - b.progress.box;
  });

  const failuresMixed = interleaveByTopic(dueFailures, null);
  const reviewsMixed = interleaveByTopic(
    dueReviews.map((entry) => entry.question),
    failuresMixed.lastTopic
  );
  const newMixed = interleaveByTopic(newQuestions, reviewsMixed.lastTopic);

  const combined = [
    ...failuresMixed.ordered,
    ...reviewsMixed.ordered,
    ...newMixed.ordered,
  ];

  return combined.slice(0, normalizedLimit);
}
