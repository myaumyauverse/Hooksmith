// Why: stop the in-memory mongod started in globalSetup so Jest exits cleanly.
export default async function globalTeardown() {
  await globalThis.__MONGOD__?.stop();
}
