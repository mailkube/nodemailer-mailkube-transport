import { describe, expect, it } from "vitest";

import { toSendParams } from "../src/payload.js";
import { normalized, wireBody } from "./helpers.js";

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
