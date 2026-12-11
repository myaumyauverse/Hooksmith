// Why: start one real mongod (not a mock) for the whole test run, so unique and TTL indexes and atomic
// updates behave as in production. Tests never read the developer's MONGODB_URI; this overrides it
// before any worker starts, and workers inherit process.env.
import { MongoMemoryServer } from 'mongodb-memory-server';

export default async function globalSetup() {
  const mongod = await MongoMemoryServer.create();
  globalThis.__MONGOD__ = mongod;
  process.env.MONGODB_URI = mongod.getUri();
  process.env.NODE_ENV = 'test';
}
