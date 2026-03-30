module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  collectCoverageFrom: [
    'packages/core/src/**/*.js',
    'packages/contracts/src/**/*.js',
    '!packages/core/src/index.js'
  ],
  coverageDirectory: '<rootDir>/coverage/unit',
  modulePathIgnorePatterns: [
    '<rootDir>/e2e',
    '<rootDir>/node_modules',
    '<rootDir>/playwright-report',
    '<rootDir>/test-results'
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/e2e/'
  ],
  transform: {}
};
