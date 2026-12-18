/**
 * The errors this transport hands Nodemailer.
 *
 * Nodemailer's callers branch on `err.code` (`EAUTH`, `EMESSAGE`...) and on `permanent`, so every
 * failure reaches them in that shape.
 */

/** The fields a {@link MailkubeTransportError} carries besides its message. */
export interface MailkubeTransportErrorFields {
  /** Nodemailer's error code, e.g. `EMESSAGE`. */
  code: string;
  /** True when retrying the same message gets the same answer. Unset when it cannot be known. */
  permanent?: boolean;
  /** The HTTP status of the API's answer, when there was one. */
  statusCode?: number;
  /** The API's machine-readable error name, e.g. `from_domain_not_allowed`. */
  errorName?: string;
  /** Seconds to wait before retrying, from the API's `Retry-After`. */
  retryAfter?: number;
  /** The API's request id, to quote to support. */
  requestId?: string;
  /** The error this one translates. */
  cause?: unknown;
}

/**
 * A send this transport could not complete, in Nodemailer's error shape.
 *
 * Check `err.code` rather than `instanceof`: the ESM and CommonJS builds each define this class.
 * `responseCode` stays unset on purpose: Nodemailer reads it as an SMTP reply code, and an HTTP
 * status read that way inverts its meaning (an HTTP 4xx is mostly final, an SMTP 4xx is "later").
 */
export class MailkubeTransportError extends Error {
  /** Nodemailer's error code. */
  readonly code: string;
  /** True when retrying the same message gets the same answer. */
  readonly permanent: boolean | undefined;
  /** The HTTP status of the API's answer, when there was one. */
  readonly statusCode: number | undefined;
  /** The API's machine-readable error name. */
  readonly errorName: string | undefined;
  /** Seconds to wait before retrying, when the API said so. */
  readonly retryAfter: number | undefined;
  /** The API's request id, when there was one. */
  readonly requestId: string | undefined;

  /**
   * Create the error.
   * @param message - The human-readable message.
   * @param fields - The code, the retry hint and the API's details.
   */
  constructor(message: string, fields: MailkubeTransportErrorFields) {
    super(message, { cause: fields.cause });
    this.name = "MailkubeTransportError";
    this.code = fields.code;
    this.permanent = fields.permanent;
    this.statusCode = fields.statusCode;
    this.errorName = fields.errorName;
    this.retryAfter = fields.retryAfter;
    this.requestId = fields.requestId;
  }
}

/**
 * The error for a message field Mailkube cannot honour, raised before any request.
 * @param field - The field, as the caller wrote it.
 * @param reason - Why Mailkube cannot honour it.
 * @returns The error: `EMESSAGE`, permanent.
 */
export function refusal(field: string, reason: string): MailkubeTransportError {
  return new MailkubeTransportError(`Mailkube cannot send ${field}: ${reason}`, {
    code: "EMESSAGE",
    permanent: true,
  });
}
