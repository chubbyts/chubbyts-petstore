import type { InputModelListSchema, Model, ModelList } from '@chubbyts/chubbyts-http-api/model';
import { describe, expect, test } from 'vitest';
import type { AggregationCursor, Collection, Db, Document, MongoClient, WithId } from 'mongodb';
import { MongoServerError } from 'mongodb';
import { useObjectMock } from '@chubbyts/chubbyts-function-mock/object-mock';
import type { z } from 'zod';
import {
  aggregationSort,
  convertSort,
  createFindModelById,
  createPersistModel,
  createRemoveModel,
  createResolveModelList,
  isDuplicateKeyError,
} from '../../src/repository.js';

const persistModelWithError = async (error: Error): Promise<unknown> => {
  type SomeModel = Model<z.ZodObject<{ name: z.ZodString; tag: z.ZodString }>>;

  const model: SomeModel = {
    id: '019c201f-6a83-7696-9899-50fbf7b2278d',
    createdAt: new Date('2022-06-12T20:08:24.793Z'),
    name: 'name1',
    tag: 'tag1',
  };

  const collectionName = 'collectionName';

  const [collection, collectionMocks] = useObjectMock<Collection>([
    {
      name: 'findOneAndReplace',
      parameters: [
        {
          id: '019c201f-6a83-7696-9899-50fbf7b2278d',
        },
        model,
        { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
      ] as unknown as Parameters<Collection['findOneAndReplace']>,
      return: Promise.reject(error),
    },
  ]);

  const [db, dbMocks] = useObjectMock<Db>([
    {
      name: 'collection',
      parameters: [collectionName],
      return: collection,
    },
  ]);

  const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
    {
      name: 'db',
      parameters: [],
      return: db,
    },
  ]);

  const persistModel = createPersistModel(mongoClient, collectionName);

  try {
    await persistModel(model);
    throw new Error('expect fail');
  } catch (e) {
    expect(collectionMocks).toHaveLength(0);
    expect(dbMocks).toHaveLength(0);
    expect(mongoClientMocks).toHaveLength(0);

    return e;
  }
};

describe('repository', () => {
  test('convertSort', () => {
    expect(convertSort({ key1: 'asc', key2: 'desc', key3: undefined })).toMatchInlineSnapshot(`
      {
        "key1": 1,
        "key2": -1,
      }
    `);
  });

  describe('aggregationSort', () => {
    test('without values', () => {
      expect(aggregationSort({ key1: undefined })).toMatchInlineSnapshot('[]');
    });

    test('with values', () => {
      expect(aggregationSort({ key1: 'asc', key2: 'desc', key3: undefined })).toMatchInlineSnapshot(`
        [
          {
            "$sort": {
              "key1": 1,
              "key2": -1,
            },
          },
        ]
      `);
    });
  });

  describe('createResolveModelList', () => {
    test('without data', async () => {
      type InputSomeModelSchema = z.ZodObject<{ name: z.ZodString }>;

      const list: ModelList<InputSomeModelSchema, InputModelListSchema> = {
        offset: 1,
        limit: 1,
        filters: { name: 'name1' },
        sort: { name: 'desc' },
        items: [],
        count: 0,
      };

      const [aggregationCursor, aggregationCursorMocks] = useObjectMock<AggregationCursor>([
        {
          name: 'toArray',
          parameters: [],
          return: Promise.resolve([
            {
              items: [],
              total: [],
            },
          ]),
        },
      ]);

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'aggregate',
          parameters: [
            [
              { $match: { name: 'name1' } },
              {
                $facet: {
                  items: [{ $sort: { name: -1 } }, { $skip: 1 }, { $limit: 1 }, { $project: { _id: 0 } }],
                  total: [{ $count: 'count' }],
                },
              },
            ],
          ],
          return: aggregationCursor,
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: ['collectionName'],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const collectionName = 'collectionName';

      const resolveModelList = createResolveModelList(mongoClient, collectionName);

      expect(await resolveModelList(list)).toMatchInlineSnapshot(`
        {
          "count": 0,
          "filters": {
            "name": "name1",
          },
          "items": [],
          "limit": 1,
          "offset": 1,
          "sort": {
            "name": "desc",
          },
        }
      `);

      expect(aggregationCursorMocks).toHaveLength(0);
      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });

    test('with data', async () => {
      type InputSomeModelSchema = z.ZodObject<{ name: z.ZodString }>;

      type SomeModel = Model<InputSomeModelSchema>;

      const model: SomeModel = {
        id: '019c201f-6a83-7696-9899-50fbf7b2278d',
        createdAt: new Date('2022-06-12T20:08:24.793Z'),
        updatedAt: new Date('2022-06-12T20:08:35.208Z'),
        name: 'name1',
      };

      const list: ModelList<InputSomeModelSchema, InputModelListSchema> = {
        offset: 1,
        limit: 1,
        filters: { name: 'name1' },
        sort: { name: 'desc' },
        items: [],
        count: 0,
      };

      const [aggregationCursor, aggregationCursorMocks] = useObjectMock<AggregationCursor>([
        {
          name: 'toArray',
          parameters: [],
          return: Promise.resolve([
            {
              items: [model],
              total: [{ count: 2 }],
            },
          ]),
        },
      ]);

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'aggregate',
          parameters: [
            [
              { $match: { name: 'name1' } },
              {
                $facet: {
                  items: [{ $sort: { name: -1 } }, { $skip: 1 }, { $limit: 1 }, { $project: { _id: 0 } }],
                  total: [{ $count: 'count' }],
                },
              },
            ],
          ],
          return: aggregationCursor,
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: ['collectionName'],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const collectionName = 'collectionName';

      const resolveModelList = createResolveModelList(mongoClient, collectionName);

      expect(await resolveModelList(list)).toMatchInlineSnapshot(`
      {
        "count": 2,
        "filters": {
          "name": "name1",
        },
        "items": [
          {
            "createdAt": 2022-06-12T20:08:24.793Z,
            "id": "019c201f-6a83-7696-9899-50fbf7b2278d",
            "name": "name1",
            "updatedAt": 2022-06-12T20:08:35.208Z,
          },
        ],
        "limit": 1,
        "offset": 1,
        "sort": {
          "name": "desc",
        },
      }
    `);

      expect(aggregationCursorMocks).toHaveLength(0);
      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });
  });

  describe('createFindModelById', () => {
    test('with found model', async () => {
      type SomeModel = Model<z.ZodObject<{ name: z.ZodString }>>;

      const model: SomeModel = {
        id: '019c201f-6a83-7696-9899-50fbf7b2278d',
        createdAt: new Date('2022-06-12T20:08:24.793Z'),
        updatedAt: new Date('2022-06-12T20:08:35.208Z'),
        name: 'name1',
      };

      const collectionName = 'collectionName';

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'findOne',
          parameters: [
            {
              id: '019c201f-6a83-7696-9899-50fbf7b2278d',
            },
            { projection: { _id: 0 } },
          ],
          return: Promise.resolve(model),
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: [collectionName],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const FindModelById = createFindModelById(mongoClient, collectionName);

      expect(await FindModelById('019c201f-6a83-7696-9899-50fbf7b2278d')).toMatchInlineSnapshot(`
      {
        "createdAt": 2022-06-12T20:08:24.793Z,
        "id": "019c201f-6a83-7696-9899-50fbf7b2278d",
        "name": "name1",
        "updatedAt": 2022-06-12T20:08:35.208Z,
      }
    `);

      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });

    test('without found model', async () => {
      const collectionName = 'collectionName';

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'findOne',
          parameters: [
            {
              id: '019c201f-6a83-7696-9899-50fbf7b2278d',
            },
            { projection: { _id: 0 } },
          ],
          return: Promise.resolve(null),
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: [collectionName],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const FindModelById = createFindModelById(mongoClient, collectionName);

      expect(await FindModelById('019c201f-6a83-7696-9899-50fbf7b2278d')).toBeUndefined();

      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });
  });

  describe('isDuplicateKeyError', () => {
    test('duplicate key error', () => {
      expect(isDuplicateKeyError(new MongoServerError({ message: 'E11000', code: 11000 }))).toBe(true);
    });

    test('other server error', () => {
      expect(isDuplicateKeyError(new MongoServerError({ message: 'other', code: 1 }))).toBe(false);
    });

    test('other error', () => {
      expect(isDuplicateKeyError(new Error('E11000'))).toBe(false);
    });
  });

  describe('createPersistModel', () => {
    test('success', async () => {
      type SomeModel = Model<z.ZodObject<{ name: z.ZodString }>>;

      const model: SomeModel = {
        id: '019c201f-6a83-7696-9899-50fbf7b2278d',
        createdAt: new Date('2022-06-12T20:08:24.793Z'),
        name: 'name1',
      };

      const collectionName = 'collectionName';

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'findOneAndReplace',
          parameters: [
            {
              id: '019c201f-6a83-7696-9899-50fbf7b2278d',
            },
            model,
            { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
          ] as unknown as Parameters<Collection['findOneAndReplace']>,
          return: Promise.resolve({
            updatedAt: new Date('2022-06-12T20:08:35.208Z'),
            ...model,
          } as unknown as WithId<Document>),
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: [collectionName],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const persistModel = createPersistModel(mongoClient, collectionName);

      expect(await persistModel(model)).toMatchInlineSnapshot(`
        {
          "createdAt": 2022-06-12T20:08:24.793Z,
          "id": "019c201f-6a83-7696-9899-50fbf7b2278d",
          "name": "name1",
          "updatedAt": 2022-06-12T20:08:35.208Z,
        }
      `);

      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });

    test('fail', async () => {
      type SomeModel = Model<z.ZodObject<{ name: z.ZodString }>>;

      const model: SomeModel = {
        id: '019c201f-6a83-7696-9899-50fbf7b2278d',
        createdAt: new Date('2022-06-12T20:08:24.793Z'),
        name: 'name1',
      };

      const collectionName = 'collectionName';

      const [collection, collectionMocks] = useObjectMock<Collection>([
        {
          name: 'findOneAndReplace',
          parameters: [
            {
              id: '019c201f-6a83-7696-9899-50fbf7b2278d',
            },
            model,
            { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
          ] as unknown as Parameters<Collection['findOneAndReplace']>,
          return: Promise.resolve(null),
        },
      ]);

      const [db, dbMocks] = useObjectMock<Db>([
        {
          name: 'collection',
          parameters: [collectionName],
          return: collection,
        },
      ]);

      const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
        {
          name: 'db',
          parameters: [],
          return: db,
        },
      ]);

      const persistModel = createPersistModel(mongoClient, collectionName);

      try {
        await persistModel(model);
        throw new Error('expect fail');
      } catch (e) {
        expect(e).toMatchInlineSnapshot(
          '[Error: Failed to persist model with id: 019c201f-6a83-7696-9899-50fbf7b2278d]',
        );
      }

      expect(collectionMocks).toHaveLength(0);
      expect(dbMocks).toHaveLength(0);
      expect(mongoClientMocks).toHaveLength(0);
    });

    test('duplicate key', async () => {
      const e = await persistModelWithError(
        new MongoServerError({
          message: 'E11000 duplicate key error collection: petstore.pets index: pets.tag dup key: { tag: "tag1" }',
          code: 11000,
          keyPattern: { tag: 1 },
          keyValue: { tag: 'tag1' },
        }),
      );

      expect({ ...(e as object) }).toMatchInlineSnapshot(`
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

    test('duplicate key without key pattern', async () => {
      const e = await persistModelWithError(
        new MongoServerError({ message: 'E11000 duplicate key error', code: 11000 }),
      );

      expect({ ...(e as object) }).toMatchInlineSnapshot(`
        {
          "_httpError": "Conflict",
          "detail": "The model conflicts with an existing one",
          "status": 409,
          "title": "Conflict",
          "type": "https://datatracker.ietf.org/doc/html/rfc2616#section-10.4.10",
        }
      `);
    });

    test('other server error', async () => {
      const error = new MongoServerError({ message: 'other', code: 1 });

      expect(await persistModelWithError(error)).toBe(error);
    });
  });

  test('createRemoveModel', async () => {
    type SomeModel = Model<z.ZodObject<{ name: z.ZodString }>>;

    const model: SomeModel = {
      id: '019c201f-6a83-7696-9899-50fbf7b2278d',
      createdAt: new Date('2022-06-12T20:08:24.793Z'),
      name: 'name1',
    };

    const collectionName = 'collectionName';

    const [collection, collectionMocks] = useObjectMock<Collection>([
      {
        name: 'deleteOne',
        parameters: [
          {
            id: '019c201f-6a83-7696-9899-50fbf7b2278d',
          },
        ],
        return: Promise.resolve({ acknowledged: true, deletedCount: 1 }),
      },
    ]);

    const [db, dbMocks] = useObjectMock<Db>([
      {
        name: 'collection',
        parameters: [collectionName],
        return: collection,
      },
    ]);

    const [mongoClient, mongoClientMocks] = useObjectMock<MongoClient>([
      {
        name: 'db',
        parameters: [],
        return: db,
      },
    ]);

    const removemodel = createRemoveModel(mongoClient, collectionName);

    await removemodel(model);

    expect(collectionMocks).toHaveLength(0);
    expect(dbMocks).toHaveLength(0);
    expect(mongoClientMocks).toHaveLength(0);
  });
});
