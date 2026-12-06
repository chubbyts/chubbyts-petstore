import { describe, expect, test } from 'vitest';
import { DrizzleQueryError } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { createUniqueViolationHttpError, isUniqueViolationError, mapPersistError } from '../../src/repository.js';
import { pets } from '../../src/schema.js';

const createDatabaseError = (code: string, detail?: string): DatabaseError => {
  const error = new DatabaseError('error', 0, 'error');
  // oxlint-disable-next-line functional/immutable-data
  error.code = code;
  // oxlint-disable-next-line functional/immutable-data
  error.detail = detail;

  return error;
};

const conflict = `
  {
    "_httpError": "Conflict",
    "detail": "The model conflicts with an existing one",
    "status": 409,
    "title": "Conflict",
    "type": "https://datatracker.ietf.org/doc/html/rfc2616#section-10.4.10",
  }
`;

describe('repository', () => {
  describe('isUniqueViolationError', () => {
    test('unique violation', () => {
      expect(isUniqueViolationError(createDatabaseError('23505'))).toBe(true);
    });

    test('other database error', () => {
      expect(isUniqueViolationError(createDatabaseError('23503'))).toBe(false);
    });

    test('other error', () => {
      expect(isUniqueViolationError(new Error('23505'))).toBe(false);
    });
  });

  describe('createUniqueViolationHttpError', () => {
    test('single column', () => {
      expect({
        ...createUniqueViolationHttpError(
          createDatabaseError('23505', 'Key (tag)=(tag1, with comma) already exists.'),
          pets,
        ),
      }).toMatchInlineSnapshot(`
        {
          "_httpError": "UnprocessableEntity",
          "invalidParameters": [
            {
              "name": "tag",
              "reason": "The value "tag1, with comma" is already used",
            },
          ],
          "status": 422,
          "title": "Unprocessable Entity",
          "type": "https://datatracker.ietf.org/doc/html/rfc4918#section-11.2",
        }
      `);
    });

    test('multiple columns, maps column names to field names', () => {
      expect({
        ...createUniqueViolationHttpError(
          createDatabaseError('23505', 'Key (tag, created_at)=(tag1, 2025-08-30 12:08:45.385) already exists.'),
          pets,
        ),
      }).toMatchInlineSnapshot(`
        {
          "_httpError": "UnprocessableEntity",
          "invalidParameters": [
            {
              "name": "tag",
              "reason": "The value "tag1" is already used",
            },
            {
              "name": "createdAt",
              "reason": "The value "2025-08-30 12:08:45.385" is already used",
            },
          ],
          "status": 422,
          "title": "Unprocessable Entity",
          "type": "https://datatracker.ietf.org/doc/html/rfc4918#section-11.2",
        }
      `);
    });

    test('multiple columns, ambiguous values', () => {
      expect({
        ...createUniqueViolationHttpError(
          createDatabaseError('23505', 'Key (tag, name)=(tag1, with comma, name1) already exists.'),
          pets,
        ),
      }).toMatchInlineSnapshot(conflict);
    });

    test('without detail', () => {
      expect({ ...createUniqueViolationHttpError(createDatabaseError('23505'), pets) }).toMatchInlineSnapshot(conflict);
    });

    test('unparsable detail', () => {
      expect({
        ...createUniqueViolationHttpError(createDatabaseError('23505', 'something else'), pets),
      }).toMatchInlineSnapshot(conflict);
    });

    test('unknown column', () => {
      expect({
        ...createUniqueViolationHttpError(createDatabaseError('23505', 'Key (unknown)=(value) already exists.'), pets),
      }).toMatchInlineSnapshot(conflict);
    });
  });

  describe('mapPersistError', () => {
    test('wrapped unique violation', () => {
      const error = new DrizzleQueryError(
        'insert into "pets" ...',
        [],
        createDatabaseError('23505', 'Key (tag)=(tag1) already exists.'),
      );

      expect({ ...(mapPersistError(error, pets) as object) }).toMatchInlineSnapshot(`
        {
          "_httpError": "UnprocessableEntity",
          "invalidParameters": [
            {
              "name": "tag",
              "reason": "The value "tag1" is already used",
            },
          ],
          "status": 422,
          "title": "Unprocessable Entity",
          "type": "https://datatracker.ietf.org/doc/html/rfc4918#section-11.2",
        }
      `);
    });

    test('unwrapped unique violation', () => {
      const error = createDatabaseError('23505', 'Key (tag)=(tag1) already exists.');

      expect((mapPersistError(error, pets) as { status: number }).status).toBe(422);
    });

    test('wrapped other database error', () => {
      const error = new DrizzleQueryError('insert into "pets" ...', [], createDatabaseError('23503'));

      expect(mapPersistError(error, pets)).toBe(error);
    });

    test('other error', () => {
      const error = new Error('other');

      expect(mapPersistError(error, pets)).toBe(error);
    });
  });
});
