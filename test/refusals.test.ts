import type { MailMessageData, SendMailOptions } from "nodemailer";
import { describe, expect, it } from "vitest";

import { readMailerHeaders } from "../src/headers.js";
import { toSendParams } from "../src/payload.js";
import { assertSendable } from "../src/refusals.js";
import { normalized, wireBody } from "./helpers.js";

const BASE = { from: "a@example.test", to: "b@example.test", subject: "Hi", text: "x" };

/** One refused field: the message carrying it, and how the error names it. */
interface Refused {
  field: string;
  message: Record<string, unknown>;
}

const REFUSED: Refused[] = [
  { field: "raw", message: { raw: "From: a@example.test\r\n\r\nbody" } },
  {
    field: "envelope",
    message: { envelope: { from: "bounce@example.test", to: ["x@example.test"] } },
  },
  { field: "sender", message: { sender: "agent@example.test" } },
  {
    field: "alternatives",
    message: { alternatives: [{ contentType: "text/x-web-markdown", content: "**x**" }] },
  },
  { field: "amp", message: { amp: "<!doctype html><html ⚡4email></html>" } },
  { field: "watchHtml", message: { watchHtml: "<b>watch</b>" } },
  { field: "icalEvent", message: { icalEvent: { method: "REQUEST", content: "BEGIN:VCALENDAR" } } },
  { field: "messageId", message: { messageId: "<mine@example.test>" } },
  { field: "date", message: { date: new Date("2027-01-01T00:00:00Z") } },
  {
    field: "attachments[0].raw",
    message: { attachments: [{ raw: "Content-Type: text/plain\r\n\r\nx" }] },
  },
  {
    field: "attachments[1].headers",
    message: {
      attachments: [
        { filename: "a.txt", content: "a" },
        { filename: "b.txt", content: "b", headers: { "X-Part": "1" } },
      ],
    },
  },
  { field: "headers.X-Multi", message: { headers: { "X-Multi": ["one", "two"] } } },
  { field: "headers", message: { headers: [{ key: "X-A", value: "1" }] } },
];

describe("assertSendable: refused fields", () => {
  it.each(REFUSED)(
    "refuses $field as EMESSAGE, permanent, naming the field",
    ({ field, message }) => {
      let error: unknown;
      try {
        assertSendable({ ...BASE, ...message });
      } catch (caught) {
        error = caught;
      }

      expect(error).toMatchObject({
        name: "MailkubeTransportError",
        code: "EMESSAGE",
        permanent: true,
      });
      expect((error as Error).message).toContain(field);
    },
  );

  it("accepts a message that sets none of them", () => {
    expect(() => assertSendable({ ...BASE, headers: { "X-One": ["single"] } })).not.toThrow();
  });

  it("accepts a refused field left empty", () => {
    const empty = {
      ...BASE,
      alternatives: [],
      sender: "",
      raw: undefined,
      headers: [],
      messageId: null,
    };
    expect(() => assertSendable(empty as unknown as MailMessageData)).not.toThrow();
  });
});

describe("ignored fields", () => {
  const IGNORED: Record<string, unknown> = {
    dkim: { domainName: "example.test", keySelector: "s1", privateKey: "not-a-key" },
    _dkim: { skipFields: "message-id" },
    dsn: { id: "x", return: "headers", notify: ["failure"], recipient: "a@example.test" },
    requireTLSExtensionEnabled: true,
    auth: { user: "u", pass: "p" },
    ses: { ConfigurationSetName: "x" },
    encoding: "base64",
    textEncoding: "quoted-printable",
    newline: "windows",
    boundaryPrefix: "----x",
    baseBoundary: "fixed",
    normalizeHeaderKey: (key: string) => key.toUpperCase(),
  };

  it.each(Object.keys(IGNORED))(
    "sends a message carrying %s as if it were not there",
    async (key) => {
      const message = { ...BASE, [key]: IGNORED[key] } as SendMailOptions;
      assertSendable(message);
      const { data, message: compiled } = await normalized(message);

      expect(await wireBody(toSendParams(data, readMailerHeaders(compiled)))).toEqual({
        ...BASE,
        to: ["b@example.test"],
      });
    },
  );

  it("sends an attachment's contentTransferEncoding as if it were not there", async () => {
    const message = {
      ...BASE,
      attachments: [{ filename: "a.txt", content: "a", contentTransferEncoding: "7bit" as const }],
    };
    assertSendable(message);
    const { data } = await normalized(message);

    expect((await wireBody(toSendParams(data))).attachments).toEqual([
      { filename: "a.txt", content: "YQ==", content_type: "text/plain" },
    ]);
  });
});
