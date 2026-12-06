import type {
  InputModelList,
  InputModelListSchema,
  InputModelSchema,
  Model,
  Sort,
} from '@chubbyts/chubbyts-http-api/model';
import type { FindModelById, PersistModel, ResolveModelList } from '@chubbyts/chubbyts-http-api/repository';
import { createConflict, createUnprocessableEntity } from '@chubbyts/chubbyts-http-error/http-error';
import type { MongoClient } from 'mongodb';
import { MongoServerError } from 'mongodb';

const filterUndefinedEntry = <T>(entry: [string, T]): entry is [string, Exclude<T, undefined>] =>
  entry[1] !== undefined;

export const convertSort = (sort: Record<string, Sort>) =>
  Object.fromEntries(
    Object.entries(sort)
      .filter(filterUndefinedEntry)
      .map(([key, value]) => [key, value === 'asc' ? 1 : -1]),
  );

export const aggregationSort = (sort: Record<string, Sort>) => {
  const $sort = convertSort(sort);

  return Object.keys($sort).length > 0 ? [{ $sort }] : [];
};

export const isDuplicateKeyError = (error: unknown): error is MongoServerError =>
  error instanceof MongoServerError && error.code === 11000;

/**
 * Maps a duplicate key error (unique index) to a 422 naming the affected fields, or to a 409 if the server does not
 * tell which index got violated.
 */
export const createDuplicateKeyHttpError = (error: MongoServerError) => {
  const keyValue: Record<string, unknown> = error.keyValue ?? {};
  const names = Object.keys(error.keyPattern ?? keyValue);

  if (names.length === 0) {
    return createConflict({ detail: 'The model conflicts with an existing one' });
  }

  return createUnprocessableEntity({
    invalidParameters: names.map((name) => ({
      name,
      reason: `The value ${JSON.stringify(keyValue[name])} is already used`,
    })),
  });
};

export const createResolveModelList = <IMS extends InputModelSchema, IMLS extends InputModelListSchema>(
  mongoClient: MongoClient,
  collectionName: string,
): ResolveModelList<IMS, IMLS> => {
  const collection = mongoClient.db().collection(collectionName);

  return async (list: InputModelList<IMLS>) => {
    const result = await collection
      .aggregate<{
        items: Model<IMS>[];
        total: { count: number }[];
      }>([
        { $match: list.filters },
        {
          $facet: {
            items: [
              ...aggregationSort(list.sort),
              { $skip: list.offset },
              { $limit: list.limit },
              { $project: { _id: 0 } },
            ],
            total: [{ $count: 'count' }],
          },
        },
      ])
      .toArray();

    return {
      ...list,
      items: result[0].items,
      count: result[0].total[0]?.count ?? 0,
    };
  };
};

export const createFindModelById = <IMS extends InputModelSchema>(
  mongoClient: MongoClient,
  collectionName: string,
): FindModelById<IMS> => {
  const collection = mongoClient.db().collection(collectionName);

  return async (id: string): Promise<Model<IMS> | undefined> => {
    const model = await collection.findOne<Model<IMS>>({ id }, { projection: { _id: 0 } });

    return model ?? undefined;
  };
};

export const createPersistModel = <IMS extends InputModelSchema>(
  mongoClient: MongoClient,
  collectionName: string,
): PersistModel<IMS> => {
  const collection = mongoClient.db().collection(collectionName);

  return async (model: Model<IMS>) => {
    const persistedModel = (await collection
      .findOneAndReplace({ id: model.id }, model, {
        upsert: true,
        returnDocument: 'after',
        projection: { _id: 0 },
      })
      .catch((error: unknown) => {
        throw isDuplicateKeyError(error) ? createDuplicateKeyHttpError(error) : error;
      })) as Model<IMS> | null;

    if (!persistedModel) {
      throw new Error(`Failed to persist model with id: ${model.id}`);
    }

    return persistedModel;
  };
};

export const createRemoveModel = (mongoClient: MongoClient, collectionName: string) => {
  const collection = mongoClient.db().collection<Model<InputModelSchema>>(collectionName);

  return async (model: Model<InputModelSchema>) => {
    await collection.deleteOne({ id: model.id });
  };
};
