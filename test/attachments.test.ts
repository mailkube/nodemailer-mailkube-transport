import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

import type { SendMailOptions } from "nodemailer";
import { afterAll, describe, expect, it } from "vitest";

import { toAttachment } from "../src/attachments.js";
import { toSendParams } from "../src/payload.js";
import { normalized, wireBody } from "./helpers.js";

const dir = mkdtempSync(join(tmpdir(), "nmk-attachments-"));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Map one message's attachments and return what the SDK sends for them.
 * @param attachments - The `attachments` option.
 * @returns The wire attachments.
 */
async function wire(attachments: SendMailOptions["attachments"]): Promise<unknown> {
  const { data } = await normalized({ from: "a@example.test", to: "b@example.test", attachments });
  return (await wireBody(toSendParams(data))).attachments;
}

/**
 * Base64 of a value, the form the API receives.
 * @param value - The bytes or UTF-8 text.
 * @returns The base64 string.
 */
function b64(value: string | Buffer): string {
  return Buffer.from(value).toString("base64");
}

describe("attachments", () => {
  it("sends a Buffer's bytes", async () => {
    const bytes = Buffer.from([0x00, 0x01, 0xfa, 0xff]);
    expect(await wire([{ filename: "a.bin", content: bytes }])).toEqual([
      { filename: "a.bin", content: "AAH6/w==", content_type: "application/octet-stream" },
    ]);
  });

  it("sends a UTF-8 string as its bytes, never as if it were base64", async () => {
    expect(await wire([{ filename: "note.txt", content: "héllo ✓" }])).toEqual([
      { filename: "note.txt", content: b64("héllo ✓"), content_type: "text/plain" },
    ]);
  });

  it("passes a string already in base64 through", async () => {
    expect(
      await wire([{ filename: "a.bin", content: "AAH6/w==", encoding: "base64" }]),
    ).toMatchObject([{ content: "AAH6/w==" }]);
  });

  it("sends a hex string as the bytes it encodes", async () => {
    expect(await wire([{ filename: "a.bin", content: "0001faff", encoding: "hex" }])).toMatchObject(
      [{ content: "AAH6/w==" }],
    );
  });

  it("reads a file path", async () => {
    const path = join(dir, "report.csv");
    writeFileSync(path, "a,b\n1,2\n");
    expect(await wire([{ path }])).toEqual([
      { filename: "report.csv", content: b64("a,b\n1,2\n"), content_type: "text/csv" },
    ]);
  });

  it("decodes a data: URI", async () => {
    expect(
      await wire([{ filename: "hello.txt", path: "data:text/plain;base64,aGVsbG8=" }]),
    ).toMatchObject([{ filename: "hello.txt", content: b64("hello") }]);
  });

  it("reads a stream", async () => {
    const content = Readable.from([Buffer.from("stream"), Buffer.from("ed")]);
    expect(await wire([{ filename: "s.txt", content }])).toMatchObject([
      { filename: "s.txt", content: b64("streamed") },
    ]);
  });

  it("sends the filename and content type Nodemailer derived", async () => {
    expect(await wire([{ content: "x", contentType: "application/pdf" }])).toMatchObject([
      { filename: "attachment-1.pdf", content_type: "application/pdf" },
    ]);
  });

  it("sends an inline image as an ordinary attachment: the API has no content id", async () => {
    expect(
      await wire([
        { filename: "logo.png", content: Buffer.from("png"), cid: "logo@example.test" },
        { filename: "pic.png", content: Buffer.from("png"), contentDisposition: "inline" },
      ]),
    ).toEqual([
      { filename: "logo.png", content: b64("png"), content_type: "image/png" },
      { filename: "pic.png", content: b64("png"), content_type: "image/png" },
    ]);
  });

  it("refuses an attachment with no content, which normalize() cannot read", async () => {
    await expect(wire([{ filename: "empty.txt", content: "" }])).rejects.toThrow(
      /attachment empty.txt has no content/,
    );
  });

  it("leaves attachments off the wire when there are none", async () => {
    expect(await wire([])).toBeUndefined();
  });

  it("throws on content Nodemailer could not read", () => {
    expect(() => toAttachment({ filename: "x", content: { unexpected: true } })).toThrow(
      /attachment x/,
    );
  });
});
