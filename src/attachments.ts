/**
 * One normalized Nodemailer attachment to an SDK `Attachment`.
 *
 * `mail.normalize()` has already read paths, URLs, streams and data URIs, decoded a string in a
 * non-UTF-8 `encoding` and base64-encoded every Buffer (setting `encoding: "base64"`). What reaches
 * here is a base64 string, or a UTF-8 string the caller gave as content.
 */
import type { Attachment } from "@mailkube/mailkube-node";

/** An attachment as `normalize()` leaves it. */
export interface NormalizedAttachment {
  /** The file name, given or derived by Nodemailer, which always sets one. */
  filename: string;
  /** The content: base64 when `encoding` says so, text otherwise. */
  content?: unknown;
  /** The MIME type, given or derived by Nodemailer, which always sets one. */
  contentType?: string;
  /** `base64` once Nodemailer encoded the content. */
  encoding?: string;
}

/**
 * Map one attachment.
 *
 * A `cid` or an inline disposition is not carried: the API's attachment model has no content id,
 * so an inline image arrives as an ordinary attachment (`.rules/NODEMAILER_INTEGRATION.md`,
 * deviation 3).
 * @param entry - The normalized attachment.
 * @returns The SDK attachment.
 * @throws {TypeError} When the content is not text: an attachment with no content, which
 *   `normalize()` hands back as the attachment object itself, or a value it could not read.
 */
export function toAttachment(entry: NormalizedAttachment): Attachment {
  const { content } = entry;
  if (typeof content !== "string") {
    throw new TypeError(`attachment ${entry.filename} has no content that could be read`);
  }
  return {
    filename: entry.filename,
    // The SDK reads a string as base64 already, so UTF-8 text goes as its bytes.
    content: entry.encoding === "base64" ? content : new TextEncoder().encode(content),
    contentType: entry.contentType,
  };
}
