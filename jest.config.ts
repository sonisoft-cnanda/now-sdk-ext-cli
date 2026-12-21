import type { JestConfigWithTsJest } from "ts-jest";

// @oclif/test's runCommand() looks for the CLI it should run by walking up from the jest binary until the path
// has no node_modules in it. When node_modules is a link to another checkout's (a git worktree, a monorepo) that
// lands on the other checkout, and every in-process command test then runs that checkout's code and passes
// whatever this one changed. Tests run the tree they are in.
process.env.OCLIF_TEST_ROOT ??= process.cwd();

const config: JestConfigWithTsJest = {
  roots: ['<rootDir>/test'],
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/index.ts",
  ],
  coverageReporters: ["html", "text", "text-summary", "cobertura"],
  detectOpenHandles: true,
  extensionsToTreatAsEsm: [".ts"],
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  testMatch: ["**/*.test.js", "**/*.test.ts"],
  testTimeout:50_000,
  transform: {
    "^.+\\.ts?$": [
      "ts-jest",
      {
        useESM: true,
      },
    ],
  },
  verbose: true,
};

export default config;
