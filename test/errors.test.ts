import {
  ApiError,
  AuthenticationError,
  ConnectionError,
  MailkubeError,
  RateLimitError,
} from "@mailkube/mailkube-node";
import { describe, expect, it } from "vitest";

import { createClient } from "../src/config.js";
import { MailkubeTransportError, toNodemailerError } from "../src/errors.js";
import { API_KEY, normalized, pendingFetch, stubFetch, type StubResponse } from "./helpers.js";

const MESSAGE = { from: "a@example.test", to: "b@example.test", subject: "Hi", text: "x" };

/**
 * Send through the real SDK against one canned answer and return the error it raised.
 * @param fetchImpl - The stub fetch.
 * @param timeoutMs - The client timeout.
 * @returns The SDK's error.
 */
async function sdkError(fetchImpl: typeof globalThis.fetch, timeoutMs?: number): Promise<unknown> {
  const client = createClient({ apiKey: API_KEY, fetch: fetchImpl, timeoutMs });
  return client.emails.send(MESSAGE).then(
    () => undefined,
    (error: unknown) => error,
  );
}

/**
 * The SDK error for an API answer.
 * @param status - The HTTP status.
 * @param name - The API error name.
 * @param headers - Extra response headers.
 * @returns The SDK's error.
 */
function answered(status: number, name: string, headers: Record<string, string> = {}) {
  const response: StubResponse = {
    status,
    body: { name, message: `${name} happened` },
    headers: { "x-request-id": "req_1", ...headers },
  };
  return sdkError(stubFetch(response).fetch);
}

describe("toNodemailerError: API answers", () => {
  it.each([
    [403, "invalid_api_key", "EAUTH", true],
    [400, "missing_user_agent", "EMESSAGE", true],
    [404, "template_not_found", "EMESSAGE", true],
    [409, "invalid_idempotent_request", "EMESSAGE", true],
    [409, "concurrent_idempotent_requests", "EMESSAGE", false],
    [422, "from_domain_not_allowed", "EMESSAGE", true],
    [500, "application_error", "EMESSAGE", false],
    [503, "application_error", "EMESSAGE", false],
    [418, "teapot", "EMESSAGE", true],
  ])("translates %i %s to %s, permanent %s", async (status, name, code, permanent) => {
    const cause = await answered(status, name);
    const error = toNodemailerError(cause);

    expect(error).toBeInstanceOf(MailkubeTransportError);
    expect(error).toMatchObject({
      name: "MailkubeTransportError",
      code,
      permanent,
      statusCode: status,
      errorName: name,
      requestId: "req_1",
      message: `${name} happened`,
    });
    expect(error.cause).toBe(cause);
    expect(error).not.toHaveProperty("responseCode");
  });

  it("keeps the 429's Retry-After, transient", async () => {
    const cause = await answered(429, "rate_limit_exceeded", { "retry-after": "7" });
    expect(cause).toBeInstanceOf(RateLimitError);

    expect(toNodemailerError(cause)).toMatchObject({
      code: "EMESSAGE",
      permanent: false,
      statusCode: 429,
      retryAfter: 7,
      errorName: "rate_limit_exceeded",
    });
  });
});

describe("toNodemailerError: no answer", () => {
  it("translates a network failure to ECONNECTION, permanent unknown", async () => {
    const cause = await sdkError(() => Promise.reject(new TypeError("fetch failed")));
    expect(cause).toBeInstanceOf(ConnectionError);

    const error = toNodemailerError(cause);
    expect(error).toMatchObject({ code: "ECONNECTION", message: "fetch failed" });
    expect((error as MailkubeTransportError).permanent).toBeUndefined();
    expect((error as MailkubeTransportError).statusCode).toBeUndefined();
    expect(error.cause).toBe(cause);
  });

  it("translates the SDK's own timeout to ETIMEDOUT", async () => {
    const cause = await sdkError(pendingFetch().fetch, 5);

    const error = toNodemailerError(cause);
    expect(error).toMatchObject({ code: "ETIMEDOUT" });
    expect((error as MailkubeTransportError).permanent).toBeUndefined();
  });
});

describe("toNodemailerError: other failures", () => {
  it("translates an SDK refusal made before any request to EMESSAGE, permanent", () => {
    const cause = new MailkubeError("idempotencyKey contains a non-ASCII character");

    expect(toNodemailerError(cause)).toMatchObject({
      code: "EMESSAGE",
      permanent: true,
      message: cause.message,
    });
  });

  it("translates a mapping exception to EMESSAGE, permanent", () => {
    const cause = new TypeError("html could not be read as text");

    expect(toNodemailerError(cause)).toMatchObject({ code: "EMESSAGE", permanent: true });
    expect(toNodemailerError(cause).cause).toBe(cause);
  });

  it("translates a thrown non-error value to EMESSAGE", () => {
    expect(toNodemailerError("boom")).toMatchObject({ code: "EMESSAGE", message: "boom" });
  });

  it("passes Nodemailer's own error through unchanged", async () => {
    const cause = await normalized({
      ...MESSAGE,
      disableFileAccess: true,
      attachments: [{ path: "/etc/hostname" }],
    }).catch((error: unknown) => error);
    expect(cause).toMatchObject({ code: "EFILEACCESS" });

    expect(toNodemailerError(cause)).toBe(cause);
  });

  it("passes a refusal through unchanged", () => {
    const refusal = new MailkubeTransportError("Mailkube cannot send raw: x", {
      code: "EMESSAGE",
      permanent: true,
    });

    expect(toNodemailerError(refusal)).toBe(refusal);
  });

  it("keeps an ApiError the SDK cannot name", () => {
    const cause = new ApiError({ errorName: "", message: "", statusCode: 502 });
    expect(cause).not.toBeInstanceOf(AuthenticationError);

    expect(toNodemailerError(cause)).toMatchObject({ code: "EMESSAGE", statusCode: 502 });
  });
});
