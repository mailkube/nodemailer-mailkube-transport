// Conventional Commits ruleset shared by the pre-commit hook and CI.
// Only `feat:`, `fix:`, and `perf:` trigger a release on `main`.
// `.cjs` because the package is `"type": "module"`: a `.js` file holding `module.exports` would be
// loaded as ESM and fail.
module.exports = {
  extends: ["@commitlint/config-conventional"],
};
