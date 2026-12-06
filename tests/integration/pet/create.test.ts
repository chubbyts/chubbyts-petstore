import fetch from 'cross-fetch';
import { describe, expect, test } from 'vitest';
import { getAuthorizationHeader } from '../auth.js';

const createPet = async () =>
  fetch(`${process.env.HTTP_URI}/api/pets`, {
    method: 'POST',
    headers: {
      ...(await getAuthorizationHeader()),
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      name: 'create.test',
      tag: 'create.duplicate',
      vaccinations: [],
    }),
  });

describe('create', () => {
  test('missing accept', async () => {
    const response = await fetch(`${process.env.HTTP_URI}/api/pets`, {
      method: 'POST',
      headers: {
        ...(await getAuthorizationHeader()),
        'content-type': 'application/json',
        accept: '',
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(406);

    expect(response.headers.get('content-type')).toBe('text/html');

    const responseData = await response.text();

    expect(responseData).toMatch(/Not Acceptable/);
  });

  test('missing content-type', async () => {
    const response = await fetch(`${process.env.HTTP_URI}/api/pets`, {
      method: 'POST',
      headers: {
        ...(await getAuthorizationHeader()),
        accept: 'application/json',
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(415);

    expect(response.headers.get('content-type')).toBe('application/json');

    const responseData = await response.json();

    expect(responseData).toMatchInlineSnapshot(`
      {
        "_httpError": "UnsupportedMediaType",
        "detail": "Allowed content-types: "application/json", "application/jsonx+xml", "application/jsonl", "application/x-jsonl", "text/jsonl", "application/ndjson", "application/x-ndjson", "application/x-www-form-urlencoded", "application/x-yaml", "application/yaml"",
        "status": 415,
        "supportedValues": [
          "application/json",
          "application/jsonx+xml",
          "application/jsonl",
          "application/x-jsonl",
          "text/jsonl",
          "application/ndjson",
          "application/x-ndjson",
          "application/x-www-form-urlencoded",
          "application/x-yaml",
          "application/yaml",
        ],
        "title": "Unsupported Media Type",
        "type": "https://datatracker.ietf.org/doc/html/rfc2616#section-10.4.16",
      }
    `);
  });

  test('validation error', async () => {
    const response = await fetch(`${process.env.HTTP_URI}/api/pets`, {
      method: 'POST',
      headers: {
        ...(await getAuthorizationHeader()),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);

    expect(response.headers.get('content-type')).toBe('application/json');

    const responseData = await response.json();

    expect(responseData).toMatchInlineSnapshot(`
      {
        "_httpError": "BadRequest",
        "context": "body",
        "invalidParameters": [
          {
            "context": {
              "code": "invalid_type",
              "expected": "string",
            },
            "name": "name",
            "reason": "Invalid input: expected string, received undefined",
          },
          {
            "context": {
              "code": "invalid_type",
              "expected": "array",
            },
            "name": "vaccinations",
            "reason": "Invalid input: expected array, received undefined",
          },
        ],
        "status": 400,
        "title": "Bad Request",
        "type": "https://datatracker.ietf.org/doc/html/rfc2616#section-10.4.1",
      }
    `);
  });

  test('body too large', async () => {
    const response = await fetch(`${process.env.HTTP_URI}/api/pets`, {
      method: 'POST',
      headers: {
        ...(await getAuthorizationHeader()),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      // over the limit of 2 MB (server.requestBodyLimit)
      body: JSON.stringify({ name: 'x'.repeat(2 * 1024 * 1024), vaccinations: [] }),
    });

    expect(response.status).toBe(413);

    expect(response.headers.get('content-type')).toBe('application/json');

    const responseData = await response.json();

    expect(responseData).toMatchInlineSnapshot(`
      {
        "_httpError": "RequestEntityTooLarge",
        "detail": "The body is larger than 2097152 bytes",
        "limit": 2097152,
        "status": 413,
        "title": "Request Entity Too Large",
        "type": "https://datatracker.ietf.org/doc/html/rfc2616#section-10.4.14",
      }
    `);
  });

  test('successful', async () => {
    const response = await fetch(`${process.env.HTTP_URI}/api/pets`, {
      method: 'POST',
      headers: {
        ...(await getAuthorizationHeader()),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        name: 'create.test',
        tag: 'tag1',
        vaccinations: [{ name: 'vaccination1' }, { name: 'vaccination2' }],
      }),
    });

    expect(response.status).toBe(201);

    expect(response.headers.get('content-type')).toBe('application/json');

    const responseData = await response.json();

    expect(responseData).toEqual({
      id: expect.any(String),
      createdAt: expect.any(String),
      name: 'create.test',
      tag: 'tag1',
      vaccinations: [{ name: 'vaccination1' }, { name: 'vaccination2' }],
      _links: {
        read: {
          href: expect.stringMatching(/^\/api\/pets/),
          attributes: {
            method: 'GET',
          },
        },
        update: {
          href: expect.stringMatching(/^\/api\/pets/),
          attributes: {
            method: 'PUT',
          },
        },
        delete: {
          href: expect.stringMatching(/^\/api\/pets/),
          attributes: {
            method: 'DELETE',
          },
        },
      },
    });

    expect((responseData as { id: string }).id[14]).toBe('7');
  });

  test('duplicate tag', async () => {
    expect((await createPet()).status).toBe(201);

    const response = await createPet();

    expect(response.status).toBe(422);

    expect(response.headers.get('content-type')).toBe('application/json');

    const responseData = await response.json();

    expect(responseData).toMatchInlineSnapshot(`
      {
        "_httpError": "UnprocessableEntity",
        "invalidParameters": [
          {
            "name": "tag",
            "reason": "The value "create.duplicate" is already used",
          },
        ],
        "status": 422,
        "title": "Unprocessable Entity",
        "type": "https://datatracker.ietf.org/doc/html/rfc4918#section-11.2",
      }
    `);
  });
});
