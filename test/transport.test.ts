import { Readable } from "node:stream";

import { version as sdkVersion } from "@mailkube/mailkube-node";
import nodemailer, { type MailDefaults, type SendMailOptions } from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MailkubeTransport,
  mailkubeTransport,
  version,
  type MailkubeSentMessageInfo,
  type WithMailkube,
} from "../src/index.js";
import { API_KEY, BASE_URL, stubFetch, type StubResponse } from "./helpers.js";

const MESSAGE = {
  from: "Acme <hello@example.test>",
  to: "customer@example.test",
  subject: "Your order shipped",
  html: "<p>It is on its way.</p>",
};

/**
 * A Nodemailer transporter over this transport, with the API stubbed at the SDK's fetch seam.
 * @param response - The canned API answer, or one per call.
 * @param defaults - Nodemailer's message defaults.
 * @returns The transporter and the stub.
 */
function setup(response: StubResponse | StubResponse[] = {}, defaults?: MailDefaults) {
  const stub = stubFetch(response);
  const transporter = nodemailer.createTransport(
    mailkubeTransport({ apiKey: API_KEY, fetch: stub.fetch }),
    defaults,
  );
  return { stub, transporter };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("sendMail through the Mailkube transport", () => {
  it("makes one POST to <baseUrl>/emails with the key, the JSON body and the User-Agent", async () => {
    const { stub, transporter } = setup({ body: { id: "em_1", message_id: "<m1@mailkube>" } });

    await transporter.sendMail(MESSAGE);

    expect(stub.calls).toHaveLength(1);
    const [request] = stub.calls;
    expect(request?.url).toBe(`${BASE_URL}emails`);
    expect(request?.method).toBe("POST");
    expect(request?.headers).toMatchObject({
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": `mailkube-node/${sdkVersion} nodemailer-mailkube-transport/${version}`,
    });
    expect(request?.headers).not.toHaveProperty("Idempotency-Key");
    expect(request?.body).toEqual({
      from: '"Acme" <hello@example.test>',
      to: ["customer@example.test"],
      subject: "Your order shipped",
      html: "<p>It is on its way.</p>",
    });
  });

  it("resolves with Mailkube's id and Message-ID, and every envelope recipient accepted", async () => {
    const { transporter } = setup({ body: { id: "em_1", message_id: "<m1@mailkube>" } });

    const info: MailkubeSentMessageInfo = await transporter.sendMail({
      ...MESSAGE,
      cc: "cc@example.test",
      bcc: "bcc@example.test",
    });

    expect(info).toEqual({
      envelope: {
        from: "hello@example.test",
        to: ["customer@example.test", "cc@example.test", "bcc@example.test"],
      },
      messageId: "<m1@mailkube>",
      accepted: ["customer@example.test", "cc@example.test", "bcc@example.test"],
      rejected: [],
      id: "em_1",
      idempotentReplayed: false,
      isScheduled: false,
    });
  });

  it("sends the README's mailkube example: tags in the body, the key as a header", async () => {
    const { stub, transporter } = setup();

    await transporter.sendMail({
      ...MESSAGE,
      mailkube: {
        tags: [{ name: "kind", value: "shipping" }],
        idempotencyKey: "order-1234-shipped",
      },
    } as WithMailkube<SendMailOptions>);

    expect(stub.calls[0]?.body).toMatchObject({ tags: [{ name: "kind", value: "shipping" }] });
    expect(stub.calls[0]?.headers["Idempotency-Key"]).toBe("order-1234-shipped");
  });

  it("reports no messageId when the API returns none, never Nodemailer's own", async () => {
    const { transporter } = setup({ body: { id: "em_1" } });

    const info = await transporter.sendMail(MESSAGE);

    expect(info).not.toHaveProperty("messageId");
  });

  it("calls back with the info in the callback form", async () => {
    const { transporter } = setup({ body: { id: "em_2" } });

    const info = await new Promise<MailkubeSentMessageInfo>((resolve, reject) => {
      transporter.sendMail(MESSAGE, (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      });
    });

    expect(info.id).toBe("em_2");
  });

  it("reports a scheduled send", async () => {
    const { stub, transporter } = setup({
      body: {
        id: "em_3",
        status: "scheduled",
        scheduled_at: "2027-01-02T03:04:05Z",
        batch_id: "batch-7",
      },
    });
    const message: WithMailkube<SendMailOptions> = {
      ...MESSAGE,
      mailkube: { scheduledAt: "2027-01-02T03:04:05Z", batchId: "batch-7" },
    };

    const info = await transporter.sendMail(message);

    expect(stub.calls[0]?.body).toMatchObject({
      scheduled_at: "2027-01-02T03:04:05Z",
      batch_id: "batch-7",
    });
    expect(info).toMatchObject({
      id: "em_3",
      isScheduled: true,
      status: "scheduled",
      scheduledAt: "2027-01-02T03:04:05Z",
      batchId: "batch-7",
    });
  });

  it("reports a replayed idempotent request", async () => {
    const { stub, transporter } = setup({
      body: { id: "em_4" },
      headers: { "Idempotent-Replayed": "true" },
    });
    const message: WithMailkube<SendMailOptions> = {
      ...MESSAGE,
      mailkube: { idempotencyKey: "order-1234-shipped" },
    };

    const info = await transporter.sendMail(message);

    expect(stub.calls[0]?.headers["Idempotency-Key"]).toBe("order-1234-shipped");
    expect(stub.calls[0]?.body).not.toHaveProperty("idempotency_key");
    expect(info.idempotentReplayed).toBe(true);
  });

  it("applies a mailkube key from Nodemailer's defaults", async () => {
    const defaults: WithMailkube<MailDefaults> = {
      from: "hello@example.test",
      mailkube: { topic: "orders" },
    };
    const { stub, transporter } = setup({}, defaults);

    await transporter.sendMail({ to: "a@example.test", subject: "Hi", text: "x" });

    expect(stub.calls[0]?.body).toMatchObject({ from: "hello@example.test", topic: "orders" });
  });

  it("reads MAILKUBE_API_KEY when no key is passed", async () => {
    vi.stubEnv("MAILKUBE_API_KEY", "mk_test_env");
    const stub = stubFetch();
    const transporter = nodemailer.createTransport(mailkubeTransport({ fetch: stub.fetch }));

    await transporter.sendMail(MESSAGE);

    expect(stub.calls[0]?.headers.Authorization).toBe("Bearer mk_test_env");
  });

  it("fails with the translated API error", async () => {
    const { transporter } = setup({
      status: 422,
      body: { name: "from_domain_not_allowed", message: "The from domain is not allowed." },
      headers: { "x-request-id": "req_9" },
    });

    await expect(transporter.sendMail(MESSAGE)).rejects.toMatchObject({
      code: "EMESSAGE",
      permanent: true,
      statusCode: 422,
      errorName: "from_domain_not_allowed",
      requestId: "req_9",
    });
  });
});

describe("what Nodemailer refuses before the transport", () => {
  it("honours disableFileAccess and makes no request", async () => {
    const { stub, transporter } = setup({}, { disableFileAccess: true });

    await expect(
      transporter.sendMail({ ...MESSAGE, attachments: [{ path: "/etc/hostname" }] }),
    ).rejects.toMatchObject({ code: "EFILEACCESS" });
    expect(stub.calls).toHaveLength(0);
  });

  it("honours maxRecipients and makes no request", async () => {
    const { stub, transporter } = setup();

    await expect(
      transporter.sendMail({ ...MESSAGE, cc: "b@example.test", maxRecipients: 1 }),
    ).rejects.toMatchObject({ code: "EMAXRECIPIENTS" });
    expect(stub.calls).toHaveLength(0);
  });
});

describe("settling once", () => {
  it("settles a mapping that throws as EMESSAGE and makes no request", async () => {
    const { stub, transporter } = setup();

    await expect(
      transporter.sendMail({ ...MESSAGE, html: { unexpected: true } as never }),
    ).rejects.toMatchObject({ code: "EMESSAGE", permanent: true });
    expect(stub.calls).toHaveLength(0);
  });

  it("settles a stream that errors inside normalize() once, with its own error", async () => {
    const { stub, transporter } = setup();
    const html = new Readable({
      read() {
        this.destroy(Object.assign(new Error("disk gone"), { code: "EIO" }));
      },
    });
    const callback = vi.fn();

    transporter.sendMail({ ...MESSAGE, html }, callback);

    await vi.waitFor(() => {
      expect(callback).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0]?.[0]).toMatchObject({ code: "EIO", message: "disk gone" });
    expect(stub.calls).toHaveLength(0);
  });

  it("does not call a callback that throws a second time", async () => {
    const { stub, transporter } = setup();
    // Run every microtask as usual, but catch what one throws, so the caller's exception is
    // recorded here instead of escaping the test.
    const thrown: unknown[] = [];
    const queue = globalThis.queueMicrotask.bind(globalThis);
    vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
      queue(() => {
        try {
          task();
        } catch (error) {
          thrown.push(error);
        }
      });
    });
    const callback = vi.fn(() => {
      throw new Error("caller bug");
    });

    transporter.sendMail(MESSAGE, callback);
    await vi.waitFor(() => {
      expect(callback).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(thrown).toEqual([new Error("caller bug")]);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(stub.calls).toHaveLength(1);
  });
});

describe("verify()", () => {
  const KEY_INFO = {
    body: {
      object: "api_key",
      key_id: "key_1",
      name: "production",
      domain: { name: "example.test" },
      organization: { name: "Acme", alias: "acme" },
    },
  };

  it("resolves true after one GET <baseUrl>/api-keys/me with the key", async () => {
    const { stub, transporter } = setup(KEY_INFO);

    await expect(transporter.verify()).resolves.toBe(true);
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0]).toMatchObject({
      url: `${BASE_URL}api-keys/me`,
      method: "GET",
      headers: { Authorization: `Bearer ${API_KEY}` },
    });
  });

  it("calls back with true in the callback form", async () => {
    const { transporter } = setup(KEY_INFO);

    const result = await new Promise<unknown>((resolve, reject) => {
      transporter.verify((error, success) => {
        if (error) {
          reject(error);
        } else {
          resolve(success);
        }
      });
    });

    expect(result).toBe(true);
  });

  it("rejects with EAUTH for a key the API refuses", async () => {
    const { transporter } = setup({
      status: 403,
      body: { name: "invalid_api_key", message: "API key is invalid" },
    });

    await expect(transporter.verify()).rejects.toMatchObject({
      code: "EAUTH",
      permanent: true,
      statusCode: 403,
      errorName: "invalid_api_key",
    });
  });

  it("calls back with EAUTH in the callback form", async () => {
    const { transporter } = setup({
      status: 403,
      body: { name: "invalid_api_key", message: "API key is invalid" },
    });

    const error = await new Promise<unknown>((resolve) => {
      transporter.verify((failure) => {
        resolve(failure);
      });
    });

    expect(error).toMatchObject({ code: "EAUTH" });
  });

  it("rejects with ECONNECTION when the API cannot be reached", async () => {
    const transporter = nodemailer.createTransport(
      mailkubeTransport({
        apiKey: API_KEY,
        fetch: () => Promise.reject(new TypeError("fetch failed")),
      }),
    );

    await expect(transporter.verify()).rejects.toMatchObject({ code: "ECONNECTION" });
  });
});

describe("the transport object", () => {
  it("is named Mailkube and carries the package version", () => {
    const transport = mailkubeTransport({ apiKey: API_KEY });

    expect(transport).toBeInstanceOf(MailkubeTransport);
    expect(transport.name).toBe("Mailkube");
    expect(transport.version).toBe(version);
    expect(nodemailer.createTransport(transport).getVersionString()).toContain(
      `Mailkube/${version}`,
    );
  });

  it("answers isIdle() and close() instead of Nodemailer's missing-method warning", () => {
    const warn = vi.fn();
    const logger = {
      level: vi.fn(),
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn,
      error: vi.fn(),
      fatal: vi.fn(),
    };
    const transport = mailkubeTransport({ apiKey: API_KEY });
    const transporter = nodemailer.createTransport(transport, {});
    transporter.logger = logger;

    expect(transporter.isIdle()).toBe(true);
    expect(transporter.close()).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it("throws the SDK's MailkubeError at creation when there is no key", () => {
    vi.stubEnv("MAILKUBE_API_KEY", undefined);

    expect(() => mailkubeTransport()).toThrow(/MAILKUBE_API_KEY/);
  });
});
