/**
 * The headers a send carries: the caller's, and the ones Nodemailer sets on the message itself.
 *
 * Header names are case-insensitive on the wire, so every name is lowercased and the records merge
 * by that name, the last one winning. The order is Nodemailer's own: the caller's `headers`, then
 * `list`, `references` and `inReplyTo` (all in `normalizedHeaders`, in that order), then the
 * headers set on the compiled message, so the API receives what an SMTP send would carry.
 */

/**
 * Headers Nodemailer sets on the compiled message rather than in `mail.data`: `priority`,
 * `xMailer` and `otp`. They replace a caller header of the same name, as in its MIME output.
 */
const MAILER_HEADERS = ["X-Priority", "X-MSMail-Priority", "Importance", "X-Mailer", "OTP-Token"];

/** The one capability read from Nodemailer's compiled message. */
export interface HeaderSource {
  /**
   * The first value of a header, as Nodemailer holds it.
   * @param name - The header name.
   */
  getHeader(name: string): unknown;
}

/**
 * A header value as text: Nodemailer holds a prepared value as `{ prepared, value }`.
 * @param value - The value as held.
 * @returns The text, or `undefined` for no value.
 */
function text(value: unknown): string | undefined {
  const flat: unknown =
    typeof value === "object" && value !== null ? (value as { value?: unknown }).value : value;
  return typeof flat === "string" || typeof flat === "number"
    ? String(flat) || undefined
    : undefined;
}

/**
 * Read the headers Nodemailer set on the compiled message.
 * @param message - The compiled message (`mail.message`).
 * @returns The headers that are set, by lowercase name.
 */
export function readMailerHeaders(message: HeaderSource): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of MAILER_HEADERS) {
    const value = text(message.getHeader(name));
    if (value !== undefined) {
      headers[name.toLowerCase()] = value;
    }
  }
  return headers;
}

/**
 * Merge the normalized headers and the mailer headers, by lowercase name, the last one winning.
 * @param normalizedHeaders - `mail.data.normalizedHeaders`, names in the caller's spelling.
 * @param mailerHeaders - The headers read from the compiled message.
 * @returns The headers, or `undefined` when there are none, so the field stays off the wire.
 */
export function toHeaders(
  normalizedHeaders: Record<string, string> | undefined,
  mailerHeaders: Record<string, string>,
): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  for (const [name, value] of [
    ...Object.entries(normalizedHeaders ?? {}),
    ...Object.entries(mailerHeaders),
  ]) {
    headers[name.toLowerCase()] = value;
  }
  return Object.keys(headers).length > 0 ? headers : undefined;
}
