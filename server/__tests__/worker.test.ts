import { createWorkerHandler, type WorkerEnv } from '../src/index';
import { SlidingWindowRateLimiter } from '../src/rate-limit';

const SAMPLE_STUDY_NOTES =
  'Consistent hashing maps both cache nodes and keys onto a ring so adding or removing a cache node only remaps roughly 1/N of keys. Virtual nodes smooth uneven data distribution across physical hosts.';

describe('Stateless Cloudflare Worker (POST /v1/generate-questions)', () => {
  const env: WorkerEnv = {
    GEMINI_API_KEY: 'test-server-only-gemini-secret',
    GEMINI_MODEL: 'gemini-2.5-flash',
  };

  it('generates validated drafts, sends API key via x-goog-api-key header (never URL), and strips LLM-invented URLs unless user supplied sourceUrl', async () => {
    let capturedUrl = '';
    let capturedApiKeyHeader: string | null = null;

    const mockFetch = jest.fn(
      async (url: string, init?: RequestInit): Promise<Response> => {
        capturedUrl = url;
        const headers = new Headers(init?.headers);
        capturedApiKeyHeader = headers.get('x-goog-api-key');

        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        questions: [
                          {
                            type: 'mcq',
                            topic: 'caching',
                            difficulty: 2,
                            prompt:
                              'Why add virtual nodes to a consistent hashing ring?',
                            options: [
                              'To eliminate network encryption',
                              'To spread load more evenly across physical servers',
                              'To force every key onto a single shard',
                              'To disable TTL expiration',
                            ],
                            answerIndex: 1,
                            hint: 'A few points on a ring create uneven arcs.',
                            explanation:
                              'Multiple virtual positions per host average out arc lengths and smooth hot spots.',
                            sourceUrl: 'https://hallucinated.invalid/fake',
                          },
                          {
                            type: 'open',
                            topic: 'partitioning',
                            difficulty: 2,
                            prompt:
                              'Explain how consistent hashing minimizes key movement during cluster resizing.',
                            checklist: [
                              'Hash ring keyspace',
                              '1/N key remapping on node join or leave',
                              'Virtual nodes for uniform balance',
                            ],
                            hint: 'Compare key movement against hash(key) % N.',
                            explanation:
                              'Only keys falling in the new or removed arc move, avoiding a full cache invalidation.',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
    );

    const handle = createWorkerHandler({
      fetchFn: mockFetch,
      idSeedFn: () => 'seed1',
    });

    const res = await handle(
      new Request('https://worker.example.com/v1/generate-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '203.0.113.10',
        },
        body: JSON.stringify({
          text: SAMPLE_STUDY_NOTES,
          count: 2,
        }),
      }),
      env
    );

    expect(res.status).toBe(200);
    expect(capturedUrl).not.toContain('test-server-only-gemini-secret');
    expect(capturedApiKeyHeader).toBe('test-server-only-gemini-secret');

    const body = (await res.json()) as {
      drafts: readonly Record<string, unknown>[];
    };
    expect(body.drafts).toHaveLength(2);
    expect(body.drafts[0]?.id).toBe('import-draft-seed1-1');
    expect(body.drafts[0]?.type).toBe('mcq');
    // LLM-invented URL was stripped because user did not pass sourceUrl
    expect(body.drafts[0]?.sourceUrl).toBeUndefined();
    expect(body.drafts[1]?.type).toBe('open');
  });

  it('rejects too-short text (400), enforces per-IP rate limiting (429 with Retry-After), and handles upstream failures (502) without leaking the API key', async () => {
    let nowMs = 1_700_000_000_000;
    const limiter = new SlidingWindowRateLimiter({
      maxRequests: 1,
      windowMs: 60_000,
      nowMs: () => nowMs,
    });

    const failingFetch = jest.fn(
      async (): Promise<Response> => new Response('Quota error', { status: 503 })
    );

    const handle = createWorkerHandler({
      fetchFn: failingFetch,
      rateLimiter: limiter,
    });

    // 1. Too-short input (< 80 chars) rejected with 400 (after consuming IP's 1 slot, so test different IPs)
    const shortRes = await handle(
      new Request('https://worker.example.com/v1/generate-questions', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.1' },
        body: JSON.stringify({ text: 'Too short.' }),
      }),
      env
    );
    expect(shortRes.status).toBe(400);

    // 2. Second request from same IP within 60s window -> 429 with Retry-After
    nowMs += 5_000;
    const rateLimitedRes = await handle(
      new Request('https://worker.example.com/v1/generate-questions', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.1' },
        body: JSON.stringify({ text: SAMPLE_STUDY_NOTES }),
      }),
      env
    );
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.headers.get('Retry-After')).toBe('55');

    // 3. Upstream failure from different IP -> 502 without leaking GEMINI_API_KEY
    const upstreamFailRes = await handle(
      new Request('https://worker.example.com/v1/generate-questions', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.2' },
        body: JSON.stringify({ text: SAMPLE_STUDY_NOTES }),
      }),
      env
    );
    expect(upstreamFailRes.status).toBe(502);
    const errText = await upstreamFailRes.text();
    expect(errText).not.toContain('test-server-only-gemini-secret');
  });
});
