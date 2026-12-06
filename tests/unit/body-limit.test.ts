import { text } from 'node:stream/consumers';
import { createServerRequestHelpers } from '@chubbyts/chubbyts-http/message-helper';
import { createBodyFactory } from '@chubbyts/chubbyts-http/message-factory';
import type { Response, ServerRequest } from '@chubbyts/chubbyts-http-types/message';
import { describe, expect, test } from 'vitest';
import { createBodyLimitMiddleware } from '../../src/body-limit.js';

const response = { status: 200 } as Response;

// a limit of 10 bytes
const middleware = createBodyLimitMiddleware(createServerRequestHelpers(), 10);

const requestWith = (body: string | Array<string>, headers: Record<string, Array<string>> = {}) =>
  ({
    headers,
    body: Array.isArray(body)
      ? (async function* () {
          for (const chunk of body) {
            yield new TextEncoder().encode(chunk);
          }
        })()
      : createBodyFactory()(body),
    attributes: {},
  }) as unknown as ServerRequest;

// the handler reads the body (answered with it)
const read = (request: ServerRequest) =>
  middleware(request, async (handlerRequest) => ({ ...response, content: await text(handlerRequest.body) }));

describe('body limit middleware', () => {
  test('a body up to the limit (also in chunks, multibyte characters by their bytes)', async () => {
    // 10 bytes: ä takes two
    expect(await read(requestWith(['{"a":', '"ä"}']))).toMatchObject({ status: 200, content: '{"a":"ä"}' });
    expect(await read(requestWith(''))).toMatchObject({ content: '' });
    // an invalid declared length: counted while reading
    expect(await read(requestWith('{}', { 'content-length': ['x'] }))).toMatchObject({ content: '{}' });
  });

  test('over the limit: 413 while reading, also in chunks (multibyte characters by their bytes)', async () => {
    const tooLarge = { status: 413, detail: 'The body is larger than 10 bytes', limit: 10 };

    await expect(read(requestWith('{"a":"bcdef"}'))).rejects.toMatchObject(tooLarge);
    // 12 bytes, 7 characters in the second chunk
    await expect(read(requestWith(['{"a":', '"äö"}']))).rejects.toMatchObject(tooLarge);
  });

  test('a declared length over the limit: 413 before reading anything', async () => {
    // reading it would fail otherwise
    // oxlint-disable-next-line require-yield
    const body = (async function* () {
      throw new Error('read');
    })();

    await expect(
      read({ headers: { 'content-length': ['11'] }, body, attributes: {} } as unknown as ServerRequest),
    ).rejects.toMatchObject({ status: 413 });
  });
});
