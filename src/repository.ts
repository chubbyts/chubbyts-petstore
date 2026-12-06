import type { ExtractTablesWithRelations } from 'drizzle-orm';
import { DrizzleQueryError, getTableColumns } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { createConflict, createUnprocessableEntity } from '@chubbyts/chubbyts-http-error/http-error';
import { DatabaseError } from 'pg';
import type * as schema from './schema.js';

export type Schema = typeof schema;
export type TablesWithRelations = ExtractTablesWithRelations<Schema>;

const UNIQUE_VIOLATION = '23505';

// e.g. "Key (tag)=(tag1) already exists." or "Key (a, b)=(1, 2) already exists."
const uniqueViolationDetailPattern = /^Key \((.+?)\)=\((.*)\) already exists\.$/;

/**
 * Resolves the driver error, drizzle wraps it into a DrizzleQueryError.
 */
const resolveDatabaseError = (error: unknown): unknown => (error instanceof DrizzleQueryError ? error.cause : error);

export const isUniqueViolationError = (error: unknown): error is DatabaseError =>
  error instanceof DatabaseError && error.code === UNIQUE_VIOLATION;

const parseUniqueViolationDetail = (detail: string | undefined): Array<[string, string]> | undefined => {
  const match = detail?.match(uniqueViolationDetailPattern);

  if (!match) {
    return undefined;
  }

  const columnNames = match[1].split(', ');

  if (columnNames.length === 1) {
    return [[columnNames[0], match[2]]];
  }

  // a value containing ", " leads to more values than columns, which makes the mapping ambiguous
  const values = match[2].split(', ');

  if (values.length !== columnNames.length) {
    return undefined;
  }

  return columnNames.map((columnName, i) => [columnName, values[i]]);
};

/**
 * Maps a unique violation to a 422 naming the affected fields, or to a 409 if the server does not tell which fields
 * are affected (or they do not belong to the given table).
 */
export const createUniqueViolationHttpError = (error: DatabaseError, table: PgTable) => {
  const fieldNameByColumnName = new Map(
    Object.entries(getTableColumns(table)).map(([fieldName, column]) => [column.name, fieldName]),
  );

  const columns = parseUniqueViolationDetail(error.detail);

  if (!columns || columns.some(([columnName]) => !fieldNameByColumnName.has(columnName))) {
    return createConflict({ detail: 'The model conflicts with an existing one' });
  }

  return createUnprocessableEntity({
    invalidParameters: columns.map(([columnName, value]) => ({
      name: fieldNameByColumnName.get(columnName) as string,
      reason: `The value ${JSON.stringify(value)} is already used`,
    })),
  });
};

/**
 * Maps a unique violation on persist to a http error, any other error get passed as is.
 */
export const mapPersistError = (error: unknown, table: PgTable): unknown => {
  const databaseError = resolveDatabaseError(error);

  return isUniqueViolationError(databaseError) ? createUniqueViolationHttpError(databaseError, table) : error;
};
