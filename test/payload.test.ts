import type { SendMailOptions } from "nodemailer";
import { describe, expect, it } from "vitest";

import { toSendParams, type WithMailkube } from "../src/payload.js";
import { normalized, wireBody, wireRequest } from "./helpers.js";

/**
 * Map a message the way the transport does, and return what the SDK puts on the wire.
 * @param options - The `sendMail()` options.
 * @returns The JSON request body.
 */
async function body(options: Parameters<typeof normalized>[0]): Promise<Record<string, unknown>> {
  const { data } = await normalized(options);
  return wireBody(toSendParams(data));
}

describe("toSendParams: addresses, subject and bodies", () => {
  it("maps from, to, cc, bcc, replyTo, subject, text and html", async () => {
    expect(
      await body({
        from: "Acme <hello@example.test>",
        to: "Ann <ann@example.test>, bob@example.test",
        cc: ["cc@example.test"],
        bcc: { name: "Hidden", address: "bcc@example.test" },
        replyTo: "support@example.test",
        subject: "Your order shipped",
        text: "It is on its way.",
        html: "<p>It is on its way.</p>",
      }),
    ).toEqual({
      from: '"Acme" <hello@example.test>',
      to: ['"Ann" <ann@example.test>', "bob@example.test"],
      cc: ["cc@example.test"],
      bcc: ['"Hidden" <bcc@example.test>'],
      reply_to: ["support@example.test"],
      subject: "Your order shipped",
      text: "It is on its way.",
      html: "<p>It is on its way.</p>",
    });
  });

  it("sends a bare from when it has no display name", async () => {
    expect(await body({ from: "hello@example.test", to: "a@example.test" })).toMatchObject({
      from: "hello@example.test",
    });
  });

  it("reads Buffer bodies as text", async () => {
    expect(
      await body({
        from: "hello@example.test",
        to: "a@example.test",
        text: Buffer.from("plain ✓"),
        html: Buffer.from("<b>rich ✓</b>"),
      }),
    ).toMatchObject({ text: "plain ✓", html: "<b>rich ✓</b>" });
  });

  it("leaves absent fields off the wire", async () => {
    expect(
      Object.keys(await body({ from: "hello@example.test", to: "a@example.test", text: "x" })),
    ).toEqual(["from", "to", "text"]);
  });

  it("sends an empty from, to and subject absent, so the API names the missing field", async () => {
    expect(await body({ from: "", to: [], subject: "", text: "x" })).toEqual({ text: "x" });
  });

  it("throws on a body Nodemailer could not read as text", async () => {
    const { data } = await normalized({
      to: "a@example.test",
      html: { unexpected: true } as never,
    });

    expect(() => toSendParams(data)).toThrow(/html/);
  });
});

describe("toSendParams: Mailkube send options", () => {
  const base = { from: "hello@example.test", to: "a@example.test", subject: "Hi" };

  it("passes every mailkube key to the SDK, under the API's wire names", async () => {
    const message: WithMailkube<SendMailOptions> = {
      ...base,
      text: "x",
      mailkube: {
        tags: [{ name: "kind", value: "shipping" }],
        topic: "orders",
        scheduledAt: new Date("2027-01-02T03:04:05.000Z"),
        batchId: "batch-7",
        idempotencyKey: "order-1234-shipped",
      },
    };
    const { data } = await normalized(message);
    const request = await wireRequest(toSendParams(data));

    expect(request.body).toEqual({
      ...base,
      to: ["a@example.test"],
      text: "x",
      tags: [{ name: "kind", value: "shipping" }],
      topic: "orders",
      scheduled_at: "2027-01-02T03:04:05.000Z",
      batch_id: "batch-7",
    });
    expect(request.headers["Idempotency-Key"]).toBe("order-1234-shipped");
  });

  it("sends a template with its version and variables", async () => {
    const message: WithMailkube<SendMailOptions> = {
      ...base,
      mailkube: {
        templateId: "6f1c2d3e-0000-4000-8000-000000000001",
        templateVersion: "latest",
        variables: { name: "Ann" },
      },
    };
    const { data } = await normalized(message);

    expect(await wireBody(toSendParams(data))).toEqual({
      ...base,
      to: ["a@example.test"],
      template_id: "6f1c2d3e-0000-4000-8000-000000000001",
      template_version: "latest",
      variables: { name: "Ann" },
    });
  });

  it("sends no Idempotency-Key when none is set", async () => {
    const { data } = await normalized({ ...base, text: "x" });

    expect((await wireRequest(toSendParams(data))).headers).not.toHaveProperty("Idempotency-Key");
  });

  it("passes only the Mailkube send options, never a message field under that key", async () => {
    const message = { ...base, text: "x", mailkube: { from: "other@example.test", topic: "t" } };
    const { data } = await normalized(message);

    expect(await wireBody(toSendParams(data))).toMatchObject({
      from: "hello@example.test",
      topic: "t",
    });
  });
});
