export const CANONICAL_TOPICS = [
  'fundamentals',
  'networking-and-dns',
  'load-balancing',
  'caching',
  'cdn',
  'databases',
  'replication',
  'partitioning',
  'consistency-and-consensus',
  'messaging',
  'api-design',
  'reliability',
  'observability',
  'security',
  'search',
  'storage',
  'mobile-system-design',
  'case-studies',
] as const;

export type CanonicalTopicId = (typeof CANONICAL_TOPICS)[number];

const CANONICAL_TOPIC_SET: ReadonlySet<string> = new Set(CANONICAL_TOPICS);

export function isCanonicalTopic(value: string): value is CanonicalTopicId {
  return CANONICAL_TOPIC_SET.has(value);
}

/**
 * User-approved 47 -> 18 legacy-to-canonical topic mapping for all 135 v1 baseline questions.
 */
export const LEGACY_TO_CANONICAL_TOPIC_MAP: Readonly<
  Record<string, CanonicalTopicId>
> = {
  // 1. fundamentals (7)
  fundamentals: 'fundamentals',
  architecture: 'fundamentals',

  // 2. networking-and-dns (2)
  networking: 'networking-and-dns',
  'networking-and-dns': 'networking-and-dns',

  // 3. load-balancing (4)
  'load-balancing': 'load-balancing',

  // 4. caching (10)
  caching: 'caching',

  // 5. cdn (3)
  cdn: 'cdn',

  // 6. databases (27)
  databases: 'databases',
  indexes: 'databases',
  transactions: 'databases',
  'specialised-db': 'databases',

  // 7. replication (13)
  replication: 'replication',
  conflicts: 'replication',

  // 8. partitioning (6)
  partitioning: 'partitioning',

  // 9. consistency-and-consensus (10)
  consistency: 'consistency-and-consensus',
  consensus: 'consistency-and-consensus',
  coordination: 'consistency-and-consensus',
  'distributed-transactions': 'consistency-and-consensus',
  'consistency-and-consensus': 'consistency-and-consensus',

  // 10. messaging (9)
  messaging: 'messaging',
  streaming: 'messaging',

  // 11. api-design (8)
  'api-design': 'api-design',
  'rate-limiting': 'api-design',
  serialization: 'api-design',

  // 12. reliability (3)
  reliability: 'reliability',

  // 13. observability (1)
  observability: 'observability',

  // 14. security (1)
  security: 'security',

  // 15. search (3)
  search: 'search',

  // 16. storage (13)
  storage: 'storage',
  'storage-engines': 'storage',
  'storage-formats': 'storage',
  probabilistic: 'storage',
  'big-data': 'storage',
  batch: 'storage',

  // 17. mobile-system-design (1)
  'design-offline-sync': 'mobile-system-design',
  'mobile-system-design': 'mobile-system-design',

  // 18. case-studies (14)
  'design-url-shortener': 'case-studies',
  'design-short-video': 'case-studies',
  'design-news-feed': 'case-studies',
  'design-chat': 'case-studies',
  'design-ride-hailing': 'case-studies',
  'design-rate-limiter': 'case-studies',
  'design-notifications': 'case-studies',
  'design-file-sync': 'case-studies',
  'design-video-streaming': 'case-studies',
  'design-web-crawler': 'case-studies',
  'design-typeahead': 'case-studies',
  'design-ticketing': 'case-studies',
  'design-payments': 'case-studies',
  'design-leaderboard': 'case-studies',
  'case-studies': 'case-studies',
};

export function normalizeLegacyTopic(topic: string): string {
  return LEGACY_TO_CANONICAL_TOPIC_MAP[topic] ?? topic;
}
