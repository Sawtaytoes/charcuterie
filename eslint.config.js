import {
  createGeneratedIgnores,
  createLogicalPropertiesRules,
  createReactRules,
  createStoryOverrides,
  createTestRules,
  createTypedRules,
} from "@charcuterie/eslint-config"
import { defineConfig } from "eslint/config"

export default defineConfig(
  createGeneratedIgnores(),
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/storybook-static/**",
      ".turbo/**",
      // Hand-written declaration files (e.g. the *-config factory
      // types) carry no runtime logic to lint, and a `.d.ts` that
      // isn't in a tsconfig `include` trips the type-aware project
      // service.
      "**/*.d.ts",
      "packages/biome-config/src/__fixtures__/**",
      "packages/eslint-config/src/__fixtures__/**",
      // A consumer's file, compiled by `publishedTypes.test.ts` with a
      // consumer's options; no tsconfig here includes it.
      "packages/ui/fixtures/**",
      "packages/tokens/preview/**",
    ],
  },
  createTypedRules({
    tsconfigRootDir: import.meta.dirname,
  }),
  createReactRules({
    files: [
      "packages/docs/**/*.tsx",
      "packages/email-viewer/**/*.tsx",
      "packages/ui/**/*.tsx",
    ],
  }),
  // The logical-properties rule applies to shipped component
  // markup, which as of M3 is `packages/ui` — every className in
  // there is the fleet's markup, so `pl-`/`mr-`/`text-left` fail
  // the lint rather than reaching a consumer.
  createLogicalPropertiesRules({
    files: [
      "packages/docs/**/*.tsx",
      "packages/email-viewer/**/*.tsx",
      "packages/ui/**/*.tsx",
    ],
  }),
  createStoryOverrides({}),
  createTestRules({}),
)
