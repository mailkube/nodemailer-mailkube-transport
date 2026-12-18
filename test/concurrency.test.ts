import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";

import { mailkubeTransport } from "../src/index.js";
import { API_KEY } from "./helpers.js";

const SENDS = 32;

describe("concurrent sends", () => {
  it(`keeps ${SENDS} sends on one transporter apart, request and result`, async () => {
    const bodies: Record<string, unknown>[] = [];
    // Answers each request after a delay that varies by request, so the sends interleave, with an
    // id derived from the request's own subject.
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(init?.body as string) as Record<string, unknown>;
      bodies.push(body);
      await new Promise((resolve) => setTimeout(resolve, (bodies.length * 7) % 13));
      return new Response(JSON.stringify({ id: `em_${String(body.subject)}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: fetchImpl }),
    );

    const infos = await Promise.all(
      Array.from({ length: SENDS }, (_, index) =>
        transporter.sendMail({
          from: "a@example.test",
          to: `user${index}@example.test`,
          subject: `s${index}`,
          text: `body ${index}`,
          headers: { "X-Index": String(index) },
          attachments: [{ filename: `f${index}.txt`, content: `file ${index}` }],
        }),
      ),
    );

    expect(bodies).toHaveLength(SENDS);
    for (const body of bodies) {
      const index = String(body.subject).slice(1);
      expect(body).toMatchObject({
        to: [`user${index}@example.test`],
        text: `body ${index}`,
        headers: { "x-index": index },
        attachments: [{ filename: `f${index}.txt` }],
      });
    }
    infos.forEach((info, index) => {
      expect(info.id).toBe(`em_s${index}`);
      expect(info.envelope.to).toEqual([`user${index}@example.test`]);
    });
  });
});
