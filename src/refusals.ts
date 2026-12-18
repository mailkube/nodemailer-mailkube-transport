/**
 * The message fields Mailkube cannot honour, refused before anything is read or sent.
 *
 * Dropping any of them would change who receives the message or what they read, so a send that
 * carries one fails instead of differing silently from what was asked. The check reads the raw
 * `mail.data`, before `mail.normalize()`, so a refused send reads no file and fetches no URL. An
 * address group is the one refusal made later (`addresses.ts`): only `normalize()` parses addresses.
 */
import type { MailMessageData } from "nodemailer";

import { refusal } from "./errors.js";

/** Message-level fields, and why Mailkube cannot honour each. A new refusal is one row here. */
const REFUSED_FIELDS: readonly (readonly [field: string, reason: string])[] = [
  ["raw", "the API takes structured fields, never a MIME message"],
  [
    "envelope",
    "the envelope is derived from to, cc and bcc; there is no separate MAIL FROM or RCPT TO",
  ],
  ["sender", "the API has no Sender field"],
  ["alternatives", "the API sends text and html only"],
  ["amp", "the API sends text and html only"],
  ["watchHtml", "the API sends text and html only"],
  ["icalEvent", "the API sends text and html only; attach the .ics file as an attachment instead"],
  ["messageId", "Mailkube assigns the Message-ID"],
  ["date", "Mailkube assigns the Date"],
];

/**
 * Whether a field asks for something: an empty string, list or nothing asks for nothing.
 * @param value - The field's value.
 * @returns True when it is set.
 */
function isSet(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return value !== undefined && value !== null && value !== "" && value !== false;
}

/**
 * Refuse per-attachment fields Mailkube cannot honour.
 * @param attachments - The raw `attachments` option.
 * @throws {MailkubeTransportError} `EMESSAGE` for a raw attachment or attachment headers.
 */
function assertAttachments(attachments: unknown): void {
  const list = (Array.isArray(attachments) ? attachments : []) as Record<string, unknown>[];
  list.forEach((attachment, index) => {
    if (isSet(attachment.raw)) {
      throw refusal(`attachments[${index}].raw`, "the API takes structured fields, never MIME");
    }
    if (isSet(attachment.headers)) {
      throw refusal(`attachments[${index}].headers`, "the API has no per-attachment headers");
    }
  });
}

/**
 * Refuse headers given in a shape Mailkube cannot send: one value per name only.
 * @param headers - The raw `headers` option.
 * @throws {MailkubeTransportError} `EMESSAGE` for a list of `{ key, value }` or a repeated header.
 */
function assertHeaders(headers: unknown): void {
  if (Array.isArray(headers)) {
    if (headers.length > 0) {
      throw refusal("headers as a list", "Mailkube headers are one value per name; pass an object");
    }
    return;
  }
  for (const [name, value] of Object.entries((headers ?? {}) as Record<string, unknown>)) {
    if (Array.isArray(value) && value.length > 1) {
      throw refusal(
        `headers.${name} with more than one value`,
        "Mailkube headers are one value per name",
      );
    }
  }
}

/**
 * Refuse a message that carries a field Mailkube cannot honour.
 * @param data - The raw `mail.data`, before `mail.normalize()`.
 * @throws {MailkubeTransportError} `EMESSAGE`, permanent, naming the field.
 */
export function assertSendable(data: MailMessageData): void {
  const fields = data as unknown as Record<string, unknown>;
  for (const [field, reason] of REFUSED_FIELDS) {
    if (isSet(fields[field])) {
      throw refusal(field, reason);
    }
  }
  assertAttachments(data.attachments);
  assertHeaders(data.headers);
}
