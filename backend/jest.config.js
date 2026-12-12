// Why: Jest runs native ESM (no Babel transform) against one real in-memory mongod per test run.
export default {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  globalSetup: '<rootDir>/tests/setup/globalSetup.js',
  globalTeardown: '<rootDir>/tests/setup/globalTeardown.js',
  // Coverage (npm run test:coverage, run in CI) is measured where the logic lives and must stay
  // at 80% or more; controllers and routes are thin glue covered by the integration tests.
  collectCoverageFrom: ['src/services/**/*.js', 'src/lib/**/*.js'],
  coverageReporters: ['text-summary', 'lcov'],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
};
