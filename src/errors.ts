/**
 * The errors this transport hands Nodemailer.
 *
 * Nodemailer's callers branch on `err.code` (`EAUTH`, `EMESSAGE`...) and on `permanent`, so every
 * failure reaches them in that shape. The SDK owns the error taxonomy; this module only translates
 * it at the boundary, and retries nothing: `mailkube.idempotencyKey` makes a caller's retry safe.
 */
import {
  ApiError,
  AuthenticationError,
  ConflictError,
  ConnectionError,
  ErrorName,
  MailkubeError,
  RateLimitError,
  ServerError,
} from "@mailkube/mailkube-node";

import { abortError } from "./cancellation.js";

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

/**
 * Whether retrying the same message can get a different answer from the API.
 * @param error - The API's error.
 * @returns True for a rate limit, a server error, or a concurrent request with the same key.
 */
function isTransient(error: ApiError): boolean {
  return (
    error instanceof RateLimitError ||
    error instanceof ServerError ||
    (error instanceof ConflictError && error.errorName === ErrorName.ConcurrentIdempotentRequests)
  );
}

/**
 * Translate an API answer.
 * @param error - The SDK's error for a non-2xx answer.
 * @returns The Nodemailer-shaped error.
 */
function fromApiError(error: ApiError): MailkubeTransportError {
  return new MailkubeTransportError(error.message, {
    code: error instanceof AuthenticationError ? "EAUTH" : "EMESSAGE",
    permanent: !isTransient(error),
    statusCode: error.statusCode,
    errorName: error.errorName,
    retryAfter: error.retryAfter,
    requestId: error.requestId,
    cause: error,
  });
}

/**
 * Translate a failure with no answer: the network, or the SDK's own timeout.
 * @param error - The SDK's connection error.
 * @returns The Nodemailer-shaped error, with `permanent` unknown.
 */
function fromConnectionError(error: ConnectionError): MailkubeTransportError {
  const timedOut = (error.cause as { name?: unknown } | undefined)?.name === "TimeoutError";
  return new MailkubeTransportError(error.message, {
    code: timedOut ? "ETIMEDOUT" : "ECONNECTION",
    cause: error,
  });
}

/**
 * Whether an error already carries a Nodemailer code: Nodemailer's own (`EFILEACCESS`,
 * `EURLACCESS`, `EFETCH`), a stream's, or a refusal of this transport's.
 * @param error - The error.
 * @returns True when it passes through unchanged.
 */
function hasCode(error: unknown): error is Error {
  return (
    error instanceof Error &&
    !(error instanceof MailkubeError) &&
    typeof (error as { code?: unknown }).code === "string"
  );
}

/**
 * Translate any failure of a send into the error Nodemailer hands the caller.
 *
 * An aborted signal decides first, read from `signal.aborted` rather than the error's name: a
 * caller aborting with `controller.abort(new Error("Job cancelled"))` makes `fetch` reject with
 * that `Error` as it is.
 * @param error - What the send threw or rejected with.
 * @param signal - The send's signal, if any.
 * @returns The error for `done`.
 */
export function toNodemailerError(error: unknown, signal?: AbortSignal): Error {
  if (signal?.aborted) {
    return abortError(signal);
  }
  if (hasCode(error)) {
    return error;
  }
  if (error instanceof ApiError) {
    return fromApiError(error);
  }
  if (error instanceof ConnectionError) {
    return fromConnectionError(error);
  }
  // An SDK refusal made before any request, or a value the mapping could not read.
  return new MailkubeTransportError(error instanceof Error ? error.message : String(error), {
    code: "EMESSAGE",
    permanent: true,
    cause: error,
  });
}
