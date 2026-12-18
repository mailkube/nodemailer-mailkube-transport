// Compiled by `npm run typecheck`, never run: the public types as an application meets them,
// against the nodemailer in the lockfile and, in the `floor` job, nodemailer 10.5.0.
import nodemailer, { type MailDefaults, type SendMailOptions, type Transporter } from "nodemailer";

import {
  mailkubeTransport,
  type MailkubeSentMessageInfo,
  type WithMailkube,
} from "../../src/index.js";

const defaults: WithMailkube<MailDefaults> = {
  from: "hello@example.test",
  mailkube: { topic: "orders" },
};
const transporter: Transporter<MailkubeSentMessageInfo> = nodemailer.createTransport(
  mailkubeTransport(),
  defaults,
);

const message: WithMailkube<SendMailOptions> = {
  to: "customer@example.test",
  subject: "Hi",
  text: "x",
  mailkube: { tags: [{ name: "kind", value: "shipping" }], idempotencyKey: "order-1" },
};

export async function send(): Promise<[messageId: string | undefined, id: string]> {
  const info = await transporter.sendMail(message);
  return [info.messageId, info.id];
}

export const unknownKey: WithMailkube<SendMailOptions> = {
  // @ts-expect-error: not a Mailkube send option
  mailkube: { priority: "high" },
};
