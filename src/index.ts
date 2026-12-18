/**
 * nodemailer-mailkube-transport
 *
 * The public surface. Named exports only, so the API is explicit and tree-shakeable.
 */
export type { MailkubeTransportOptions } from "./config.js";
export type { MailkubeMessageOptions, WithMailkube } from "./payload.js";
export { version } from "./version.js";
