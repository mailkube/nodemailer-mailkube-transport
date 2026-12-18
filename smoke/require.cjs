// CommonJS entry of the smoke check.
//
//   node smoke/require.cjs
//
// Many Nodemailer applications are CommonJS and `require()` their transport. This resolves
// through the `require` condition of the exports map and must yield the same public surface as
// the ESM entry. The shared checks are ESM, so they arrive through a dynamic `import()`.

const nodemailer = require("nodemailer");
const pkg = require("nodemailer-mailkube-transport");
const manifest = require("nodemailer-mailkube-transport/package.json");

import("./checks.mjs")
  .then(({ runChecks }) => runChecks(pkg, nodemailer, manifest.version))
  .then((summary) => {
    console.log(`require(): ${summary}`);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
