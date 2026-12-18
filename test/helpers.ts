/**
 * Shared test helpers: a stub `fetch` for the real SDK (no network).
 *
 * The SDK's `fetch` option is its dependency-inversion seam (`.rules/SDK_CONTRACT.md`). Injecting a
 * stub through it keeps the suite network-free while the real SDK still builds every request,
 * maps every error and decodes every response, so a renamed SDK parameter fails here.
 */

import { Mailkube, type SendEmailParams } from "@mailkube/mailkube-node";
import nodemailer, {
  type MailMessage,
  type MailMessageData,
  type SendMailOptions,
} from "nodemailer";

/** The API base URL the SDK uses when nothing else is configured. */
export const BASE_URL = "https://api.mailkube.com/mta/v1/";

/** The test key. Never a real one. */
export const API_KEY = "mk_test";

/** Whatever the runtime's fetch accepts as its first argument. */
type FetchInput = Parameters<typeof globalThis.fetch>[0];

/** A request captured by the stub fetch. */
export interface Captured {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | undefined;
  signal: AbortSignal | null | undefined;
}

/** What the stub fetch answers with. */
export interface StubResponse {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/** A stub fetch plus the requests it saw. */
export interface Stub {
  fetch: typeof globalThis.fetch;
  calls: Captured[];
}

/**
 * Record one request the way the SDK makes it.
 * @param input - The fetch input.
 * @param init - The fetch init.
 * @returns The captured request.
 */
function capture(input: FetchInput, init?: RequestInit): Captured {
  return {
    url: input instanceof Request ? input.url : input.toString(),
    method: init?.method ?? "GET",
    headers: (init?.headers ?? {}) as Record<string, string>,
    body:
      typeof init?.body === "string"
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined,
    signal: init?.signal,
  };
}

/**
 * Build the response the stub answers with.
 * @param answer - The canned response.
 * @returns The response.
 */
function respond(answer: StubResponse): Response {
  const payload = answer.body === undefined ? { id: "em_1" } : answer.body;
  return new Response(typeof payload === "string" ? payload : JSON.stringify(payload), {
    status: answer.status ?? 200,
    headers: answer.headers,
  });
}

/**
 * Build a stub fetch that records requests and answers with canned responses.
 *
 * A list answers each call in turn and repeats the last entry once exhausted.
 * @param response - The canned response, or one per call in order.
 * @returns The stub and its call log.
 */
export function stubFetch(response: StubResponse | StubResponse[] = {}): Stub {
  const queue = Array.isArray(response) ? response : [response];
  const calls: Captured[] = [];
  const fetchImpl = (input: FetchInput, init?: RequestInit): Promise<Response> => {
    calls.push(capture(input, init));
    return Promise.resolve(respond(queue[Math.min(calls.length - 1, queue.length - 1)] ?? {}));
  };
  return { fetch: fetchImpl, calls };
}

/**
 * Build a stub fetch that never answers, and rejects only when its request is aborted.
 *
 * The rejection is the signal's `reason`, as the platform's own `fetch` rejects.
 * @returns The stub and its call log.
 */
export function pendingFetch(): Stub {
  const calls: Captured[] = [];
  const fetchImpl = (input: FetchInput, init?: RequestInit): Promise<Response> => {
    calls.push(capture(input, init));
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      signal?.addEventListener("abort", () => {
        reject(signal.reason as Error);
      });
    });
  };
  return { fetch: fetchImpl, calls };
}

/**
 * Send parameters through the real SDK over a stub fetch, and return the request it made.
 * @param params - The send parameters.
 * @returns The request the SDK sent.
 */
export async function wireRequest(params: SendEmailParams): Promise<Captured> {
  const stub = stubFetch();
  await new Mailkube({ apiKey: API_KEY, fetch: stub.fetch }).emails.send(params);
  return stub.calls[0]!;
}

/**
 * Send parameters through the real SDK over a stub fetch, and return the JSON body it sent.
 * @param params - The send parameters.
 * @returns The request body the SDK put on the wire.
 */
export async function wireBody(params: SendEmailParams): Promise<Record<string, unknown>> {
  return (await wireRequest(params)).body ?? {};
}

/** What Nodemailer hands a transport: the normalized data and the compiled message. */
export interface Normalized {
  data: MailMessageData;
  message: MailMessage["message"];
}

/**
 * Run a message through Nodemailer's own pipeline up to the transport, and return what
 * `mail.normalize()` produced, as a transport receives it.
 *
 * A fixture builder, not the unit under test: it keeps every fixture the shape Nodemailer really
 * produces, so a change in that shape fails the unit tests too.
 * @param options - The `sendMail()` options.
 * @returns The normalized data and the compiled message.
 */
export function normalized(options: SendMailOptions): Promise<Normalized> {
  return nodemailer
    .createTransport<Normalized>({
      name: "capture",
      version: "0.0.0",
      send(mail, done) {
        mail.normalize((error, data) => {
          done(error, { data, message: mail.message });
        });
      },
    })
    .sendMail(options);
}
