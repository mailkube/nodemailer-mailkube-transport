// The smoke checks, shared by the ESM and CommonJS entry points.
//
// These run against the PACKED TARBALL installed into a scratch project, not against `src/`, so
// they exercise exactly what an application installs: the exports map and the built output.
//
//   - `version`  the build baked in the version instead of reading package.json at runtime

/**
 * Throw unless the condition holds.
 * @param {unknown} condition - What must be true.
 * @param {string} message - What went wrong if it is not.
 */
export function assert(condition, message) {
  if (!condition) {
    throw new Error(`smoke check failed: ${message}`);
  }
}

/**
 * Run every check against an installed copy of the package.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @param {string} expectedVersion - The version the installed package.json declares.
 * @returns {Promise<string>} A one-line summary, for the CI log.
 */
export async function runChecks(pkg, expectedVersion) {
  assert(
    pkg.version === expectedVersion,
    `reported version ${pkg.version} is not the installed version ${expectedVersion}`,
  );
  return `nodemailer-mailkube-transport ${pkg.version}: all smoke checks passed`;
}
