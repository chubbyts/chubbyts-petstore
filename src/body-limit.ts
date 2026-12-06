import { createRequestEntityTooLarge } from '@chubbyts/chubbyts-http-error/http-error';
import type { Body, ServerRequest } from '@chubbyts/chubbyts-http-types/message';
import type { ServerRequestHelpers } from '@chubbyts/chubbyts-http-types/message-helper';
import type { Middleware } from '@chubbyts/chubbyts-http-types/middleware';

const createTooLarge = (limit: number) =>
  createRequestEntityTooLarge({ detail: `The body is larger than ${limit} bytes`, limit });

// thrown while the handler reads the body: answered by the api (its error middleware) as a 413, a declared length over
// the limit before reading anything
async function* limitBody(body: Body, limit: number, contentLength: number): Body {
  if (contentLength > limit) {
    throw createTooLarge(limit);
  }

  // oxlint-disable-next-line functional/no-let
  let size = 0;

  for await (const chunk of body) {
    size += chunk.byteLength;

    if (size > limit) {
      throw createTooLarge(limit);
    }

    yield chunk;
  }
}

const headerOf = (request: ServerRequest, name: string): string => request.headers[name]?.[0] ?? '';

/**
 * The body of a request up to the limit (in bytes), also without a reverse proxy limiting it (client_max_body_size).
 */
export const createBodyLimitMiddleware =
  (serverRequestHelpers: ServerRequestHelpers, limit: number): Middleware =>
  async (request, handler) =>
    handler(
      serverRequestHelpers.withBody(
        request,
        limitBody(request.body, limit, Number(headerOf(request, 'content-length'))),
      ),
    );
