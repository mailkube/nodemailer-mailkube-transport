import type { SendMailOptions } from "nodemailer";
import { describe, expect, it } from "vitest";

import { readMailerHeaders, toHeaders } from "../src/headers.js";
import { toSendParams } from "../src/payload.js";
import { normalized, wireBody } from "./helpers.js";

const BASE = { from: "a@example.test", to: "b@example.test", text: "x" };

/**
 * Map one message's headers as the transport does and return what the SDK sends.
 * @param options - The `sendMail()` options beyond the base message.
 * @returns The wire headers.
 */
async function wire(options: SendMailOptions): Promise<unknown> {
  const { data, message } = await normalized({ ...BASE, ...options });
  return (await wireBody(toSendParams(data, readMailerHeaders(message)))).headers;
}

describe("headers", () => {
  it("sends custom headers with lowercase names", async () => {
    expect(await wire({ headers: { "X-Campaign": "spring", "X-Tenant": "42" } })).toEqual({
      "x-campaign": "spring",
      "x-tenant": "42",
    });
  });

  it("sends a prepared header value as given", async () => {
    expect(await wire({ headers: { "X-Raw": { prepared: true, value: "a=b; c" } } })).toEqual({
      "x-raw": "a=b; c",
    });
  });

  it("sends inReplyTo and references encoded by Nodemailer", async () => {
    expect(
      await wire({
        inReplyTo: "first@example.test",
        references: ["root@example.test", "first@example.test"],
      }),
    ).toEqual({
      references: "<root@example.test> <first@example.test>",
      "in-reply-to": "<first@example.test>",
    });
  });

  it("sends a capitalised References header as written", async () => {
    expect(await wire({ headers: { References: "<root@example.test>" } })).toEqual({
      references: "<root@example.test>",
    });
  });

  it("lets the references field win over a References header", async () => {
    expect(
      await wire({ headers: { References: "<old@example.test>" }, references: "new@example.test" }),
    ).toEqual({ references: "<new@example.test>" });
  });

  it("sends the List-* headers Nodemailer builds from list", async () => {
    expect(
      await wire({
        list: {
          unsubscribe: { url: "https://example.test/u?id=1", comment: "Unsubscribe" },
          id: { url: "news.example.test", comment: "News" },
        },
      }),
    ).toEqual({
      "list-unsubscribe": "<https://example.test/u?id=1> (Unsubscribe)",
      "list-id": '"News" <news.example.test>',
    });
  });

  it("sends the priority headers for a high priority", async () => {
    expect(await wire({ priority: "high" })).toEqual({
      "x-priority": "1 (Highest)",
      "x-msmail-priority": "High",
      importance: "High",
    });
  });

  it("sends the priority headers for a low priority", async () => {
    expect(await wire({ priority: "low" })).toEqual({
      "x-priority": "5 (Lowest)",
      "x-msmail-priority": "Low",
      importance: "Low",
    });
  });

  it("lets xMailer win over a caller's X-Mailer, as in Nodemailer's MIME output", async () => {
    expect(await wire({ headers: { "X-Mailer": "caller" }, xMailer: "Shop 2.1" })).toEqual({
      "x-mailer": "Shop 2.1",
    });
  });

  it("keeps the last of two names that differ only by case", async () => {
    expect(await wire({ headers: { "X-Tag": "first", "x-tag": "last" } })).toEqual({
      "x-tag": "last",
    });
  });

  it("sends the OTP-Token header Nodemailer builds from otp", async () => {
    expect(await wire({ otp: { code: "123456", origin: "https://example.test" } })).toEqual({
      "otp-token": '"123456"; origin="https://example.test"',
    });
  });

  it("leaves headers off the wire when there are none", async () => {
    expect(await wire({})).toBeUndefined();
  });
});

describe("toHeaders", () => {
  it("merges by lowercase name, mailer headers last", () => {
    expect(toHeaders({ "X-Priority": "3", "X-A": "1" }, { "x-priority": "1 (Highest)" })).toEqual({
      "x-priority": "1 (Highest)",
      "x-a": "1",
    });
  });

  it("gives undefined when there is nothing to send", () => {
    expect(toHeaders(undefined, {})).toBeUndefined();
  });
});

describe("readMailerHeaders", () => {
  it("reads only the headers Nodemailer sets on the compiled message, as text", () => {
    const values: Record<string, unknown> = {
      "X-Priority": { prepared: true, value: "1 (Highest)" },
      Importance: "High",
      "X-MSMail-Priority": "",
      "X-Mailer": 3,
      Subject: "not a mailer header",
    };
    expect(readMailerHeaders({ getHeader: (name: string) => values[name] })).toEqual({
      "x-priority": "1 (Highest)",
      importance: "High",
      "x-mailer": "3",
    });
  });
});
