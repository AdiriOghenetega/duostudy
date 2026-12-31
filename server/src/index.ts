import { generateDraftsWithGemini, type FetchLike } from './gemini';
import { SlidingWindowRateLimiter } from './rate-limit';
import {
  MAX_REQUEST_BYTES,
  parseAndSanitizeGenerateRequest,
} from './schema';

export interface WorkerEnv {
  readonly GEMINI_API_KEY?: string;
  readonly GEMINI_MODEL?: string;
  readonly ALLOWED_ORIGIN?: string;
}

export interface CreateWorkerHandlerOptions {
  readonly fetchFn?: FetchLike;
  readonly rateLimiter?: SlidingWindowRateLimiter;
  readonly idSeedFn?: () => string;
}

function buildCorsHeaders(allowedOrigin: string = '*'): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export function createWorkerHandler(options: CreateWorkerHandlerOptions = {}) {
  const rateLimiter = options.rateLimiter ?? new SlidingWindowRateLimiter();
  const fetchFn = options.fetchFn ?? fetch;
  const idSeedFn = options.idSeedFn ?? (() => String(Date.now()));

  return async function handleRequest(
    request: Request,
    env: WorkerEnv
  ): Promise<Response> {
    const cors = buildCorsHeaders(env.ALLOWED_ORIGIN ?? '*');
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname !== '/v1/generate-questions') {
      return jsonResponse({ error: 'Not found.' }, 404, cors);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, cors);
    }

    const apiKey = env.GEMINI_API_KEY?.trim();
    if (apiKey === undefined || apiKey.length === 0) {
      return jsonResponse(
        { error: 'Draft generation service is not configured.' },
        500,
        cors
      );
    }

    const contentLengthHeader = request.headers.get('content-length');
    if (
      contentLengthHeader !== null &&
      Number(contentLengthHeader) > MAX_REQUEST_BYTES
    ) {
      return jsonResponse(
        { error: 'Request payload is too large.' },
        413,
        cors
      );
    }

    const clientIp =
      request.headers.get('cf-connecting-ip') ??
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      'anonymous';

    const rateCheck = rateLimiter.checkAndRecord(clientIp);
    if (!rateCheck.allowed) {
      return jsonResponse(
        {
          error: 'Rate limit exceeded. Please wait before generating more drafts.',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        429,
        {
          ...cors,
          'Retry-After': String(rateCheck.retryAfterSeconds),
        }
      );
    }

    const rawTextBody = await request.text();
    if (rawTextBody.length > MAX_REQUEST_BYTES) {
      return jsonResponse(
        { error: 'Request payload is too large.' },
        413,
        cors
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawTextBody) as unknown;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, cors);
    }

    const sanitizedReq = parseAndSanitizeGenerateRequest(parsedJson);
    if (!sanitizedReq.ok) {
      return jsonResponse({ error: sanitizedReq.error }, 400, cors);
    }

    try {
      const drafts = await generateDraftsWithGemini({
        apiKey,
        model: env.GEMINI_MODEL ?? 'gemini-2.5-flash',
        request: sanitizedReq.value,
        fetchFn,
        idSeed: idSeedFn(),
      });

      return jsonResponse({ drafts }, 200, cors);
    } catch (err) {
      const safeMessage =
        err instanceof Error
          ? err.message
          : 'Failed to generate draft questions.';
      return jsonResponse({ error: safeMessage }, 502, cors);
    }
  };
}

const defaultHandler = createWorkerHandler();

const workerExport = {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return defaultHandler(request, env);
  },
};

export default workerExport;
