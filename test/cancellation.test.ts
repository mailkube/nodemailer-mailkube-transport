import { Readable } from "node:stream";

import nodemailer, { type MailMessage } from "nodemailer";
import { describe, expect, it, vi } from "vitest";

import { abortError } from "../src/cancellation.js";
import { toNodemailerError } from "../src/errors.js";
import { mailkubeTransport, type MailkubeSentMessageInfo } from "../src/index.js";
import { API_KEY, pendingFetch, stubFetch } from "./helpers.js";

const MESSAGE = { from: "a@example.test", to: "b@example.test", subject: "Hi", text: "x" };

/**
 * A signal whose listeners are counted, to prove the transport removes its own.
 * @param controller - The controller to watch.
 * @returns The signal and the listeners still registered on it.
 */
function watched(controller: AbortController) {
  const { signal } = controller;
  const live = new Set<unknown>();
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  vi.spyOn(signal, "addEventListener").mockImplementation((type, listener, options) => {
    live.add(listener);
    add(type, listener, options);
  });
  vi.spyOn(signal, "removeEventListener").mockImplementation((type, listener, options) => {
    live.delete(listener);
    remove(type, listener, options);
  });
  return { signal, live };
}

/**
 * Wait for a callback-form send to settle, and a little longer, to catch a second call.
 * @param callback - The send's callback.
 */
async function settledOnce(callback: ReturnType<typeof vi.fn>): Promise<void> {
  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalled();
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(callback).toHaveBeenCalledTimes(1);
}

describe("cancelling a send", () => {
  it("declares that it honours the signal itself", () => {
    expect(mailkubeTransport({ apiKey: API_KEY }).supportsAbortSignal).toBe(true);
  });

  it("sends nothing for a signal already aborted", async () => {
    const stub = stubFetch();
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch }),
    );

    await expect(
      transporter.sendMail({ ...MESSAGE, signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({
      name: "AbortError",
      code: "EABORT",
    });
    expect(stub.calls).toHaveLength(0);
  });

  it("checks for a signal aborted before send() is reached, and resolves nothing", async () => {
    const stub = stubFetch();
    const transport = mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch });
    const reason = new Error("gone");
    const normalize = vi.fn();
    const mail = { data: { ...MESSAGE, signal: AbortSignal.abort(reason) }, normalize };
    const done = vi.fn();

    transport.send(mail as unknown as MailMessage<MailkubeSentMessageInfo>, done);

    await settledOnce(done);
    expect(done.mock.calls[0]?.[0]).toMatchObject({
      name: "AbortError",
      code: "EABORT",
      cause: reason,
    });
    expect(normalize).not.toHaveBeenCalled();
    expect(stub.calls).toHaveLength(0);
  });

  it("settles at once when aborted while normalize() reads a stream that never ends", async () => {
    const stub = stubFetch();
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch }),
    );
    const controller = new AbortController();
    const html = new Readable({
      read() {
        // Never pushes: the content never arrives.
      },
    });
    const callback = vi.fn();

    transporter.sendMail({ ...MESSAGE, html, signal: controller.signal }, callback);
    await new Promise((resolve) => setTimeout(resolve, 20));
    controller.abort();

    await settledOnce(callback);
    expect(callback.mock.calls[0]?.[0]).toMatchObject({ name: "AbortError", code: "EABORT" });
    expect(stub.calls).toHaveLength(0);
  });

  it("aborts the request in flight, with the caller's reason as the cause", async () => {
    const pending = pendingFetch();
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: pending.fetch }),
    );
    const controller = new AbortController();
    const reason = new Error("Job cancelled");
    const callback = vi.fn();

    transporter.sendMail({ ...MESSAGE, signal: controller.signal }, callback);
    await vi.waitFor(() => {
      expect(pending.calls).toHaveLength(1);
    });
    controller.abort(reason);

    await settledOnce(callback);
    const error = callback.mock.calls[0]?.[0] as Error & { code: string; permanent?: boolean };
    expect(error).toMatchObject({
      name: "AbortError",
      code: "EABORT",
      message: "Message sending aborted",
    });
    expect(error.cause).toBe(reason);
    expect(error.permanent).toBeUndefined();
    expect(pending.calls[0]?.signal?.aborted).toBe(true);
  });

  it("refuses a signal that is not an AbortSignal through Nodemailer's own ECONFIG", async () => {
    const stub = stubFetch();
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch }),
    );

    await expect(
      transporter.sendMail({ ...MESSAGE, signal: { aborted: false } as unknown as AbortSignal }),
    ).rejects.toMatchObject({ code: "ECONFIG" });
    expect(stub.calls).toHaveLength(0);
  });
});

describe("the abort listener", () => {
  it("is removed after a send that succeeds", async () => {
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: stubFetch().fetch }),
    );
    const { signal, live } = watched(new AbortController());

    await transporter.sendMail({ ...MESSAGE, signal });

    expect(live.size).toBe(0);
  });

  it("is removed after a send that fails", async () => {
    const stub = stubFetch({ status: 500, body: { name: "application_error", message: "x" } });
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch }),
    );
    const { signal, live } = watched(new AbortController());

    await expect(transporter.sendMail({ ...MESSAGE, signal })).rejects.toMatchObject({
      code: "EMESSAGE",
    });

    expect(live.size).toBe(0);
  });

  it("is removed after a send that is aborted", async () => {
    const pending = pendingFetch();
    const transporter = nodemailer.createTransport(
      mailkubeTransport({ apiKey: API_KEY, fetch: pending.fetch }),
    );
    const controller = new AbortController();
    const { signal, live } = watched(controller);

    const sent = transporter.sendMail({ ...MESSAGE, signal });
    await vi.waitFor(() => {
      expect(pending.calls).toHaveLength(1);
    });
    controller.abort();
    await expect(sent).rejects.toMatchObject({ code: "EABORT" });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(live.size).toBe(0);
  });
});

describe("abortError and the error translation", () => {
  it("builds Nodemailer's abort error from the signal", () => {
    const reason = new Error("why");
    const controller = new AbortController();
    controller.abort(reason);

    expect(abortError(controller.signal)).toMatchObject({
      name: "AbortError",
      code: "EABORT",
      message: "Message sending aborted",
      cause: reason,
    });
  });

  it("translates any error raised while the signal is aborted to EABORT, whatever its name", () => {
    const controller = new AbortController();
    controller.abort(new Error("Job cancelled"));

    expect(toNodemailerError(new TypeError("fetch failed"), controller.signal)).toMatchObject({
      code: "EABORT",
      name: "AbortError",
    });
  });

  it("translates as usual while the signal is not aborted", () => {
    expect(toNodemailerError(new TypeError("x"), new AbortController().signal)).toMatchObject({
      code: "EMESSAGE",
    });
  });
});
