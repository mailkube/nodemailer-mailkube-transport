/**
 * The Nodemailer transport: the adapter between `mail` and the Mailkube SDK.
 *
 * The only file that touches Nodemailer's `mail`: it refuses, normalizes, maps, sends, translates
 * and settles. Every mapping lives in the pure modules it calls.
 */
import type { Mailkube } from "@mailkube/mailkube-node";
import type { MailMessage, MailMessageData, Transport } from "nodemailer";

import { watchAbort } from "./cancellation.js";
import { createClient, type MailkubeTransportOptions } from "./config.js";
import { toNodemailerError } from "./errors.js";
import { readMailerHeaders } from "./headers.js";
import { toSendParams } from "./payload.js";
import { assertSendable } from "./refusals.js";
import {
  toSentMessageInfo,
  type MailkubeEnvelope,
  type MailkubeSentMessageInfo,
} from "./result.js";
import { version } from "./version.js";

/** The callback Nodemailer hands `send()`, typed here: nodemailer 10.5.0 exports no name for it. */
type Done = (error: Error | null, info?: MailkubeSentMessageInfo) => void;

/** The callback of `verify()`. */
type VerifyDone = (error: Error | null, success?: true) => void;

/**
 * Resolve the message's content and addresses.
 * @param mail - Nodemailer's message.
 * @returns The normalized data.
 */
function normalize(mail: MailMessage<MailkubeSentMessageInfo>): Promise<MailMessageData> {
  return new Promise((resolve, reject) => {
    mail.normalize((error, data) => {
      if (error) {
        reject(error);
      } else {
        resolve(data);
      }
    });
  });
}

/** Sends a Nodemailer message through the Mailkube API. */
export class MailkubeTransport implements Transport<MailkubeSentMessageInfo> {
  /** The transport's name, shown in Nodemailer's version string. */
  readonly name = "Mailkube";
  /** This package's version. */
  readonly version = version;
  /** Cancellation is handled here: Nodemailer stops watching the signal when it calls `send()`. */
  readonly supportsAbortSignal = true;
  readonly #client: Mailkube;

  /**
   * @param options - The client options; every unset one falls back to the SDK's default.
   * @throws {MailkubeError} When no API key is passed and `MAILKUBE_API_KEY` is unset.
   */
  constructor(options: MailkubeTransportOptions = {}) {
    this.#client = createClient(options);
  }

  /**
   * Send one message. `done` is called exactly once.
   * @param mail - Nodemailer's message.
   * @param done - Called with the error, or with the result.
   */
  send(mail: MailMessage<MailkubeSentMessageInfo>, done: Done): void {
    // Nodemailer refuses a signal that is not an AbortSignal (ECONFIG) before calling send().
    const { signal } = mail.data;
    let settled = false;
    const settle = (error: Error | null, info?: MailkubeSentMessageInfo): void => {
      if (settled) {
        return;
      }
      settled = true;
      // Called outside the promise chain below, so a callback that throws cannot settle twice.
      queueMicrotask(() => {
        done(error, info);
      });
    };
    // Registered before send() returns; an abort settles at once, and the late result is dropped.
    const watch = watchAbort(signal, (error) => {
      settle(error);
    });
    if (settled) {
      return;
    }
    this.#deliver(mail, signal)
      .then(
        (info) => {
          settle(null, info);
        },
        (error: unknown) => {
          settle(toNodemailerError(error, signal));
        },
      )
      .finally(() => {
        watch.dispose();
      });
  }

  /**
   * Check the API key with one `GET api-keys/me`. It counts as a use of the key.
   * @returns `true`, or a rejection with the translated error (`EAUTH` for a key the API refuses).
   */
  verify(): Promise<true>;
  /**
   * Check the API key with one `GET api-keys/me`. It counts as a use of the key.
   * @param callback - Called with the translated error, or with `true`.
   */
  verify(callback: VerifyDone): void;
  /**
   * Check the API key, in Nodemailer's promise or callback form.
   * @param callback - Called with the translated error, or with `true`.
   * @returns The promise when no callback is given.
   */
  verify(callback?: VerifyDone): Promise<true> | undefined {
    const verified = this.#client.credential.info().then(
      () => true as const,
      (error: unknown) => {
        throw toNodemailerError(error);
      },
    );
    if (!callback) {
      return verified;
    }
    // Called outside the promise chain, as send() calls done.
    verified.then(
      (success) => {
        queueMicrotask(() => {
          callback(null, success);
        });
      },
      (error: unknown) => {
        queueMicrotask(() => {
          callback(error as Error);
        });
      },
    );
    return undefined;
  }

  /** Nothing to release: each send is one HTTP request. */
  close(): void {
    // No pool and no open connection.
  }

  /**
   * Always idle: there is no queue.
   * @returns `true`.
   */
  isIdle(): boolean {
    return true;
  }

  /**
   * Refuse, normalize, map and send one message.
   * @param mail - Nodemailer's message.
   * @param signal - The send's signal, merged by the SDK into its `fetch`.
   * @returns The result of the send.
   */
  async #deliver(
    mail: MailMessage<MailkubeSentMessageInfo>,
    signal: AbortSignal | undefined,
  ): Promise<MailkubeSentMessageInfo> {
    assertSendable(mail.data);
    const data = await normalize(mail);
    signal?.throwIfAborted();
    const params = toSendParams(data, readMailerHeaders(mail.message));
    const email = await this.#client.emails.send({ ...params, signal });
    return toSentMessageInfo(email, data.envelope as MailkubeEnvelope);
  }
}

/**
 * Create the Mailkube transport, for `nodemailer.createTransport()`.
 * @param options - The client options; with none, the key is read from `MAILKUBE_API_KEY`.
 * @returns The transport.
 * @throws {MailkubeError} When no API key is passed and `MAILKUBE_API_KEY` is unset.
 */
export function mailkubeTransport(options?: MailkubeTransportOptions): MailkubeTransport {
  return new MailkubeTransport(options);
}
