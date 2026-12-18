/**
 * nodemailer-mailkube-transport
 *
 * The public surface. Named exports only, so the API is explicit and tree-shakeable.
 */
export { mailkubeTransport, MailkubeTransport } from "./transport.js";
export { MailkubeTransportError } from "./errors.js";
export type { MailkubeTransportOptions } from "./config.js";
export type { MailkubeMessageOptions, WithMailkube } from "./payload.js";
export type { MailkubeEnvelope, MailkubeSentMessageInfo } from "./result.js";
export { version } from "./version.js";
