import js from "@eslint/js";
import jsdoc from "eslint-plugin-jsdoc";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // commitlint.config.cjs is a CommonJS tool config shared across every mailkube repository (not
  // part of the ESM source).
  // `smoke/` runs against the PACKED TARBALL, so it resolves "nodemailer-mailkube-transport" (not
  // `../src`), is outside the TS program, and would fail type-aware linting rather than be linted
  // by it.
  {
    ignores: ["dist/**", "coverage/**", "node_modules/**", "commitlint.config.cjs", "smoke/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked, // strict typing (#6) + SOLID smells (#5)
  sonarjs.configs.recommended, // SOLID / KISS smells (#3/#5)
  jsdoc.configs["flat/recommended-typescript"], // docs (#4)
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      complexity: ["error", 10], // KISS (#3)
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
          },
        },
      ],
    },
  },
  {
    // Config + build scripts are not part of the TS program: no type-aware linting.
    files: ["**/*.{js,cjs,mjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Tests relax docs + complexity: a test's name is its documentation, and table-driven cases
    // are repetitive by nature.
    files: ["test/**", "**/*.test.ts"],
    rules: {
      "jsdoc/require-jsdoc": "off",
      complexity: "off",
      "sonarjs/no-duplicate-string": "off",
      // Test fixtures need realistic-looking fake secrets.
      "sonarjs/hardcoded-secret-signatures": "off",
      // The rule reads every nodemailer.createTransport() call as an SMTP transport missing
      // `secure`; the tests only ever pass this package's transport or a capturing one.
      "sonarjs/no-clear-text-protocols": "off",
    },
  },
);
