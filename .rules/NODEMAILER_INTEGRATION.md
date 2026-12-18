# The Nodemailer realization

Load this alongside `.rules/INTEGRATION_CONTRACT.md` when touching the transport, the payload
mapping, the options, the error translation or cancellation.

`INTEGRATION_CONTRACT.md` says what every mailkube framework integration does. This file says how
those rules land in Nodemailer, and records the four places this package deviates.

## What belongs where

| File | Owns |
|---|---|
| `src/config.ts` | **the one config module**: `MailkubeTransportOptions` to `new Mailkube(...)`, unset options omitted, the User-Agent suffix |
| `src/refusals.ts` | `assertSendable(data)`: refuses, before any content is resolved or request made, a field Mailkube cannot honour |
| `src/addresses.ts` | a normalized Nodemailer address to the string the API parses back; an address group refused |
| `src/headers.ts` | the caller's headers and the compiled message's own headers to one record, lowercase names, Nodemailer's precedence |
| `src/attachments.ts` | one normalized Nodemailer attachment to an SDK `Attachment` |
| `src/payload.ts` | **the one payload module**: normalized message data, the mailer headers and `data.mailkube` to `SendEmailParams` |
| `src/cancellation.ts` | the abort listener: registered synchronously, removed once, the `EABORT` error |
| `src/errors.ts` | `MailkubeTransportError` and the SDK-error-to-Nodemailer-error translation |
| `src/result.ts` | the SDK's `Email` to the `info` object `sendMail()` resolves with |
| `src/transport.ts` | `MailkubeTransport`: refuse, normalize, map, send, translate, settle once. The only file that touches `mail` |

Nothing else may build a client or map a message. The pure modules take and return plain values;
Nodemailer is imported only as types (`import type`), erased from the build.

## The extension point is `send(mail, done)`

A Nodemailer transport is an object with `name`, `version` and `send(mail, done)`, passed to
`createTransport()`. `done` must be called exactly once, and its second argument is what
`sendMail()` resolves with.

- **Content goes through `mail.normalize()`**, Nodemailer's documented path for API transports. It
  resolves bodies and attachments from paths, URLs, streams and data URIs (honouring
  `disableFileAccess` and `disableUrlAccess`), parses every address field and builds
  `normalizedHeaders`. Never a second parser here.
- **Refusals read the raw `mail.data`**, before `normalize()` runs, so a refused send reads no file
  and fetches no URL. Two exceptions come after it: an address group, since only `normalize()`
  parses addresses, and an attachment with empty content, which `normalize()` hands back as the
  attachment object itself.
- **The mailer headers are read from the compiled message** (`mail.message.getHeader()`):
  `X-Priority`, `X-MSMail-Priority`, `Importance`, `X-Mailer`, `OTP-Token`. Nodemailer sets them on
  the MIME tree, not on `mail.data`.

## The callback discipline

One `settle(error, info)` guards every exit of `send()`:

1. It calls `done` at most once, through `queueMicrotask`, so an exception thrown by the caller's
   callback escapes as Nodemailer's own would, instead of landing in the transport's promise chain
   and calling `done` a second time.
2. Every step runs inside one `try`, the mapping included: a mapping exception settles as
   `EMESSAGE` and never escapes `send()`.
3. The abort listener is removed in a `finally`, whatever settled the send.

## Cancellation

`supportsAbortSignal: true` hands cancellation of an in-flight send to the transport, under
Nodemailer's contract (https://nodemailer.com/guides/cancelling-a-send):

- the listener on `mail.data.signal` is registered synchronously, before `send()` returns, and a
  signal already aborted settles at once with nothing sent;
- an abort while `normalize()` reads a file or a URL settles at once; the late result is dropped by
  the settle guard;
- the signal is passed to the SDK, which merges it into its `fetch`, so an abort cancels the
  request;
- the error is named `AbortError`, code `EABORT`, `cause` the signal's `reason`. The decision reads
  `signal.aborted`, never the cause's name: `controller.abort(new Error("Job cancelled"))` makes
  `fetch` reject with that `Error`.

## Errors

`MailkubeTransportError` carries Nodemailer's `code` and `permanent` (retrying the same message
gets the same answer), the HTTP status as `statusCode`, and the SDK's `errorName`, `retryAfter`,
`requestId`, with the SDK error as `cause`. `responseCode` stays unset: in Nodemailer it is an SMTP
reply code, and an HTTP 4xx read as SMTP 4xx means "retry later", the opposite of most of them.
`err.code` is the supported check, not `instanceof`: the ESM and CommonJS builds each define the
class. Nodemailer's own errors (`EFILEACCESS`, `EURLACCESS`, `EFETCH`, stream errors) pass through
unchanged. No retries: `mailkube.idempotencyKey` makes the application's retry safe.

## Deviations from the shared contract

Each is deliberate, and each is the kind of thing that gets "fixed" by someone who has not read
this file.

1. **No webhook entry point** (`INTEGRATION_CONTRACT.md`, Webhooks). Nodemailer has no HTTP server,
   so an application receives delivery events with the SDK's `verify()` in its own framework.
2. **`MailkubeSentMessageInfo` does not extend Nodemailer's `SentMessageInfo`.** That type's
   `messageId` is required, and the SDK's `Email.messageId` is optional ("when the deployment
   returns one"). The transport never reports an id the message does not carry: Nodemailer's own
   generated Message-ID is not the one Mailkube sends.
3. **Inline images degrade instead of being refused**, the one exception to the refusal rule. An
   attachment with a `cid` or `contentDisposition: "inline"` is sent as an ordinary attachment,
   because the API's attachment model has no content id. Kept for parity with the laravel, rails
   and spring-boot integrations' documented behaviour.
4. **The extension point is asynchronous by callback.** The transport follows it: it settles `done`
   once and starts nothing of its own (no pool, no queue, no timer beyond the SDK's timeout).

## Tests

Unit tests drive the **real SDK** over a stub `fetch` (`test/helpers.ts`), never a fake of the SDK:
a fake would keep passing after the SDK renamed a parameter this package passes. Integration tests
run the transport inside Nodemailer itself, `createTransport()` and `sendMail()` from the real
`nodemailer` package, and assert on the requests the stub recorded. No live sending, no real key,
no network.

The Nodemailer version is a matrix axis: the `floor` job runs the whole suite against
`nodemailer@10.5.0` and `@mailkube/mailkube-node@1.3.1`, the `test` job against the lockfile. No test
is gated on the installed version; every feature used is present on every release the peer range
`^10.5.0` accepts.
