// Why: shared DB lifecycle for integration tests. Each Jest worker gets its own database on the shared
// mongod so parallel test files never see each other's data; collections are wiped between tests.
import mongoose from 'mongoose';
import { beforeAll, afterEach, afterAll } from '@jest/globals';
import { connectDB } from '../../src/config/db.js';

/** URI of this worker's private database on the shared in-memory mongod. */
export function testDbUri() {
  const uri = new URL(process.env.MONGODB_URI);
  uri.pathname = `/hooksmith-test-${process.env.JEST_WORKER_ID ?? '0'}`;
  return uri.toString();
}

export function useTestDB() {
  beforeAll(async () => {
    await connectDB(testDbUri());
  });

  afterEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
