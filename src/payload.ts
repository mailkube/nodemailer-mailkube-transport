/**
 * The one payload module: Nodemailer's normalized message to the SDK's send parameters.
 *
 * It reads `mail.data` after `mail.normalize()`, where content is resolved and addresses parsed,
 * so nothing here reads a file, fetches a URL or parses an address.
 */
import type { SendEmailParams } from "@mailkube/mailkube-node";
import type { Address, MailMessageData } from "nodemailer";

import { formatAddress, formatAddresses } from "./addresses.js";
import { toAttachment, type NormalizedAttachment } from "./attachments.js";
import { toHeaders } from "./headers.js";

/** The SDK send options a message may carry under its `mailkube` key. */
const MAILKUBE_KEYS = [
  "tags",
  "topic",
  "templateId",
  "templateVersion",
  "variables",
  "scheduledAt",
  "batchId",
  "idempotencyKey",
] as const;

/**
 * The Mailkube send options of one message, read from its `mailkube` key: the SDK's own fields,
 * with the SDK's documentation. Nodemailer's `defaults` apply to the key as to any other, shallowly,
 * so an `idempotencyKey` set there would be shared by every message.
 */
export type MailkubeMessageOptions = Pick<SendEmailParams, (typeof MAILKUBE_KEYS)[number]>;

/**
 * A Nodemailer message or defaults type that carries the `mailkube` key:
 * `WithMailkube<SendMailOptions>`, `WithMailkube<MailDefaults>`. Nodemailer's types have no index
 * signature, so an inline literal with the key is an excess-property error; type the object you
 * hold with this instead.
 */
export type WithMailkube<T> = T & { mailkube?: MailkubeMessageOptions };

/**
 * The Mailkube send options of a message, and nothing else under that key.
 * @param data - The message data.
 * @returns The options that are set.
 */
function mailkubeOptions(data: MailMessageData): MailkubeMessageOptions {
  const given = (data as WithMailkube<MailMessageData>).mailkube ?? {};
  return Object.fromEntries(
    MAILKUBE_KEYS.filter((key) => given[key] !== undefined).map((key) => [key, given[key]]),
  );
}

/**
 * A body as `normalize()` leaves it: text, or absent.
 * @param value - The normalized `text` or `html`.
 * @param field - Its name, for the error.
 * @returns The text, or `undefined` when there is none.
 * @throws {TypeError} When Nodemailer could not read the value as text.
 */
function body(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new TypeError(`${field} could not be read as text`);
  }
  return value;
}

/**
 * Map a normalized message to the SDK's send parameters.
 *
 * A `from`, `to` or `subject` left empty is sent absent rather than refused here: the API is the
 * authority on what a send requires, and its `missing_required_field` names the field. The same
 * holds for a `templateId` sent with `html` or `text`.
 * @param data - `mail.data` after `mail.normalize()`.
 * @param mailerHeaders - The headers Nodemailer set on the compiled message (`readMailerHeaders`).
 * @returns The send parameters.
 */
export function toSendParams(
  data: MailMessageData,
  mailerHeaders: Record<string, string> = {},
): SendEmailParams {
  const from = data.from as Address | null | undefined;
  const attachments = (data.attachments ?? []) as NormalizedAttachment[];
  const params: Partial<SendEmailParams> = {
    from: from ? formatAddress(from) : undefined,
    to: formatAddresses(data.to as Address[] | null | undefined),
    cc: formatAddresses(data.cc as Address[] | null | undefined),
    bcc: formatAddresses(data.bcc as Address[] | null | undefined),
    replyTo: formatAddresses(data.replyTo as Address[] | null | undefined),
    subject: data.subject || undefined,
    text: body(data.text, "text"),
    html: body(data.html, "html"),
    headers: toHeaders(data.normalizedHeaders, mailerHeaders),
    attachments: attachments.length > 0 ? attachments.map(toAttachment) : undefined,
  };
  return { ...params, ...mailkubeOptions(data) } as SendEmailParams;
}
