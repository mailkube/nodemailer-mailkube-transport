// ESM entry of the smoke check.
//
//   node smoke/run.mjs
//
// Run it from a scratch project that has the packed tarball installed with nodemailer, so
// "nodemailer-mailkube-transport" is a BARE SPECIFIER resolved through the exports map.

import { runChecks } from "./checks.mjs";

import nodemailer from "nodemailer";
import * as pkg from "nodemailer-mailkube-transport";
import manifest from "nodemailer-mailkube-transport/package.json" with { type: "json" };

console.log(await runChecks(pkg, nodemailer, manifest.version));
