import bundledQuestionsJson from '../../../assets/data/questions.json';
import {
  CANONICAL_TOPICS,
  isCanonicalTopic,
  LEGACY_TO_CANONICAL_TOPIC_MAP,
} from '../topics';
import { validateQuestionBank } from '../validator';

type BaselineTuple = readonly [
  id: string,
  legacyTopic: string,
  expectedModule: number | null,
];

const BASELINE_135_QUESTIONS: readonly BaselineTuple[] = [
  ['mcq-001', 'fundamentals', null],
  ['mcq-002', 'fundamentals', null],
  ['mcq-003', 'fundamentals', null],
  ['mcq-004', 'fundamentals', null],
  ['mcq-005', 'load-balancing', null],
  ['mcq-006', 'load-balancing', null],
  ['mcq-007', 'load-balancing', null],
  ['mcq-008', 'caching', null],
  ['mcq-009', 'caching', null],
  ['mcq-010', 'caching', null],
  ['mcq-011', 'caching', null],
  ['mcq-012', 'caching', null],
  ['mcq-013', 'cdn', null],
  ['mcq-014', 'cdn', null],
  ['mcq-015', 'databases', null],
  ['mcq-016', 'databases', null],
  ['mcq-017', 'databases', null],
  ['mcq-018', 'databases', null],
  ['mcq-019', 'databases', null],
  ['mcq-020', 'replication', null],
  ['mcq-021', 'replication', null],
  ['mcq-022', 'replication', null],
  ['mcq-023', 'partitioning', null],
  ['mcq-024', 'partitioning', null],
  ['mcq-025', 'partitioning', null],
  ['mcq-026', 'partitioning', null],
  ['mcq-027', 'consistency', null],
  ['mcq-028', 'consistency', null],
  ['mcq-029', 'consistency', null],
  ['mcq-030', 'messaging', null],
  ['mcq-031', 'messaging', null],
  ['mcq-032', 'messaging', null],
  ['mcq-033', 'messaging', null],
  ['mcq-034', 'messaging', null],
  ['mcq-035', 'api-design', null],
  ['mcq-036', 'api-design', null],
  ['mcq-037', 'api-design', null],
  ['mcq-038', 'api-design', null],
  ['mcq-039', 'rate-limiting', null],
  ['mcq-040', 'rate-limiting', null],
  ['mcq-041', 'reliability', null],
  ['mcq-042', 'reliability', null],
  ['mcq-043', 'reliability', null],
  ['mcq-044', 'storage', null],
  ['mcq-045', 'search', null],
  ['mcq-046', 'probabilistic', null],
  ['mcq-047', 'observability', null],
  ['mcq-048', 'security', null],
  ['open-001', 'design-url-shortener', null],
  ['open-002', 'design-short-video', null],
  ['open-003', 'design-news-feed', null],
  ['open-004', 'design-chat', null],
  ['open-005', 'design-ride-hailing', null],
  ['open-006', 'design-rate-limiter', null],
  ['open-007', 'design-notifications', null],
  ['open-008', 'design-file-sync', null],
  ['open-009', 'design-video-streaming', null],
  ['open-010', 'design-web-crawler', null],
  ['open-011', 'design-typeahead', null],
  ['open-012', 'design-ticketing', null],
  ['open-013', 'design-payments', null],
  ['open-014', 'design-leaderboard', null],
  ['open-015', 'design-offline-sync', null],
  ['mcq-049', 'fundamentals', 1],
  ['mcq-050', 'indexes', 2],
  ['mcq-051', 'indexes', 3],
  ['mcq-052', 'indexes', 3],
  ['mcq-053', 'indexes', 4],
  ['mcq-054', 'storage-engines', 5],
  ['mcq-055', 'storage-engines', 5],
  ['mcq-056', 'indexes', 6],
  ['mcq-057', 'indexes', 6],
  ['mcq-058', 'transactions', 7],
  ['mcq-059', 'transactions', 8],
  ['mcq-060', 'transactions', 9],
  ['mcq-061', 'transactions', 10],
  ['mcq-062', 'transactions', 11],
  ['mcq-063', 'transactions', 12],
  ['mcq-064', 'transactions', 13],
  ['mcq-065', 'storage-formats', 14],
  ['mcq-066', 'serialization', 15],
  ['mcq-067', 'serialization', 15],
  ['mcq-068', 'replication', 16],
  ['mcq-069', 'replication', 17],
  ['mcq-070', 'replication', 18],
  ['mcq-071', 'replication', 19],
  ['mcq-072', 'conflicts', 20],
  ['mcq-073', 'conflicts', 21],
  ['mcq-074', 'replication', 22],
  ['mcq-075', 'replication', 23],
  ['mcq-076', 'replication', 24],
  ['mcq-077', 'partitioning', 25],
  ['mcq-078', 'distributed-transactions', 26],
  ['mcq-079', 'partitioning', 27],
  ['mcq-080', 'consensus', 28],
  ['mcq-081', 'consensus', 29],
  ['mcq-082', 'consensus', 30],
  ['mcq-083', 'coordination', 31],
  ['mcq-084', 'databases', 32],
  ['mcq-085', 'databases', 33],
  ['mcq-086', 'databases', 34],
  ['mcq-087', 'databases', 35],
  ['mcq-088', 'databases', 36],
  ['mcq-089', 'big-data', 37],
  ['mcq-090', 'big-data', 38],
  ['mcq-091', 'batch', 39],
  ['mcq-092', 'batch', 40],
  ['mcq-093', 'batch', 41],
  ['mcq-094', 'streaming', 42],
  ['mcq-095', 'messaging', 43],
  ['mcq-096', 'streaming', 44],
  ['mcq-097', 'streaming', 45],
  ['mcq-098', 'search', 46],
  ['mcq-099', 'search', 47],
  ['mcq-100', 'specialised-db', 48],
  ['mcq-101', 'specialised-db', 49],
  ['mcq-102', 'specialised-db', 50],
  ['mcq-103', 'caching', 51],
  ['mcq-104', 'caching', 52],
  ['mcq-105', 'caching', 53],
  ['mcq-106', 'caching', 54],
  ['mcq-107', 'cdn', 55],
  ['mcq-108', 'storage', 56],
  ['mcq-109', 'storage', 56],
  ['mcq-110', 'load-balancing', 57],
  ['mcq-111', 'networking', 58],
  ['mcq-112', 'networking', 59],
  ['mcq-113', 'architecture', 60],
  ['mcq-114', 'architecture', 60],
  ['open-016', 'storage-engines', 5],
  ['open-017', 'transactions', 10],
  ['open-018', 'replication', 23],
  ['open-019', 'consensus', 29],
  ['open-020', 'distributed-transactions', 26],
  ['open-021', 'caching', 52],
];

describe('135-question baseline survival and 18-topic canonical mapping', () => {
  it('defines all 18 canonical curriculum topics', () => {
    expect(CANONICAL_TOPICS).toHaveLength(18);
    expect(BASELINE_135_QUESTIONS).toHaveLength(135);
  });

  it('preserves all 135 baseline IDs, original module numbers, old topic in subtopic, and maps topic to the approved canonical slug', () => {
    const validated = validateQuestionBank(bundledQuestionsJson);
    expect(validated.ok).toBe(true);
    if (!validated.ok) {
      throw new Error(JSON.stringify(validated.errors));
    }

    const byId = new Map(validated.value.questions.map((q) => [q.id, q]));
    expect(byId.size).toBeGreaterThanOrEqual(135);

    for (const [id, legacyTopic, expectedModule] of BASELINE_135_QUESTIONS) {
      const question = byId.get(id);
      expect(question).toBeDefined();
      expect(question?.subtopic).toBe(legacyTopic);
      expect(question?.module ?? null).toBe(expectedModule);

      const expectedCanonical = LEGACY_TO_CANONICAL_TOPIC_MAP[legacyTopic];
      expect(expectedCanonical).toBeDefined();
      expect(question?.topic).toBe(expectedCanonical);
      expect(isCanonicalTopic(question?.topic ?? '')).toBe(true);
    }
  });
});
