# nodemailer-mailkube-transport

[![CI](https://github.com/mailkube/nodemailer-mailkube-transport/actions/workflows/ci.yml/badge.svg)](https://github.com/mailkube/nodemailer-mailkube-transport/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/nodemailer-mailkube-transport)](https://www.npmjs.com/package/nodemailer-mailkube-transport)
[![Node](https://img.shields.io/node/v/nodemailer-mailkube-transport)](package.json)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Code of Conduct](https://img.shields.io/badge/Contributor%20Covenant-2.1-purple.svg)](CODE_OF_CONDUCT.md)

The official Nodemailer transport for [Mailkube](https://mailkube.com): `sendMail()` goes out
through the Mailkube API, by way of the official SDK,
[`@mailkube/mailkube-node`](https://github.com/mailkube/mailkube-node).

## Install

```bash
npm install nodemailer nodemailer-mailkube-transport
```

## Quick start

```js
const nodemailer = require("nodemailer");
const { mailkubeTransport } = require("nodemailer-mailkube-transport");

const transporter = nodemailer.createTransport(mailkubeTransport()); // reads MAILKUBE_API_KEY

const info = await transporter.sendMail({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Your order shipped",
  html: "<p>It is on its way.</p>",
});

console.log(info.id, info.messageId);
```

The ESM form is the same with `import nodemailer from "nodemailer"` and
`import { mailkubeTransport } from "nodemailer-mailkube-transport"`.

Each `sendMail()` is one `POST /emails`. The promise resolves once the API has accepted the
message, and `info` carries:

- `id`, the message's id in the Mailkube API and in its webhooks;
- `messageId`, the Message-ID Mailkube assigned (absent when the API returns none);
- `envelope` and `accepted`, every recipient, Bcc included, with `rejected` always empty, since
  the API accepts or refuses a message whole;
- `idempotentReplayed` and `isScheduled`, plus `status`, `scheduledAt` and `batchId` on a scheduled
  send.

## What carries over

Nodemailer resolves the message first (`mail.normalize()`), so files, URLs, streams and data URIs
work as they do with SMTP, and `disableFileAccess`, `disableUrlAccess` and `maxRecipients` still
apply. Then the transport maps it:

- `from`, `to`, `cc`, `bcc`, `replyTo`, `subject`, `text` and `html`;
- attachments, in any encoding Nodemailer reads;
- custom headers, `inReplyTo`, `references`, `list`, `priority`, `xMailer` and `otp`;
- cancellation through `signal`, which aborts the request in flight.

Three limits catch people first. Inline images (`cid:`) arrive as ordinary attachments, because the
API's attachments carry no content id, so the HTML shows a broken image. `alternatives`, `amp`,
`watchHtml` and `icalEvent` are refused: the API sends `text` and `html` only. `raw` is refused too,
as the API takes fields, never a MIME message. A refused field fails the send with `EMESSAGE` before
any file is read or request made, rather than sending something other than what you asked for.
[docs/message-mapping.md](docs/message-mapping.md) has every field.

## Mailkube features on a message

Tags, topics, templates, scheduling and idempotency go under a `mailkube` key on the message:

```js
await transporter.sendMail({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Your order shipped",
  html: "<p>It is on its way.</p>",
  mailkube: {
    tags: [{ name: "kind", value: "shipping" }],
    idempotencyKey: "order-1234-shipped",
  },
});
```

Sent twice with the same `idempotencyKey`, the message goes out once, and the second answer has
`info.idempotentReplayed` set. In TypeScript, type a message held in a variable as
`WithMailkube<SendMailOptions>`. [docs/mailkube-features.md](docs/mailkube-features.md) covers each
option.

## Check your key

```js
await transporter.verify(); // true, or rejects with EAUTH
```

`verify()` makes one `GET /api-keys/me`, the same check a send makes, so it counts as a use of the
key.

## Errors

A failed send rejects with Nodemailer's error codes: `EAUTH` for a key the API refuses, `EMESSAGE`
for anything the API turns down or the transport refuses, `ECONNECTION` and `ETIMEDOUT` when no
answer came back, and `EABORT` for a cancelled send. `permanent` says whether sending the same
message again can succeed: a 429, a 5xx or a concurrent request with the same idempotency key are
transient. An API refusal also carries `statusCode`, `errorName` (such as
`from_domain_not_allowed`) and `requestId`, and a 429 its `retryAfter` in seconds. Nothing is
retried for you. Check `err.code` rather than `instanceof`.
[docs/errors.md](docs/errors.md) has the full table.

## Coming from another transport

Two things change. The transport takes a Mailkube API key (`apiKey`, or `MAILKUBE_API_KEY`) where
SMTP took `auth`, and provider-specific options move under the message's `mailkube` key. Everything
Nodemailer itself handles stays where it was.

## Requirements

Node.js 22.12 or later, and Nodemailer 10.5.0 or later (`^10.5.0`, a peer dependency).

## Documentation

The [Mailkube docs](https://docs.mailkube.com/sdks/nodemailer) cover setup from the Mailkube side.
The pages below live in this repository.

- [How it works](docs/how-it-works.md): the path of one message, and the module map.
- [Configuration](docs/configuration.md): options, environment variables, `verify()`, logging.
- [Message mapping](docs/message-mapping.md): every Nodemailer field, and what becomes of it.
- [Mailkube features](docs/mailkube-features.md): tags, topics, templates, scheduling, idempotency.
- [Errors](docs/errors.md): codes, `permanent`, cancellation, retrying safely.
- [Troubleshooting](docs/troubleshooting.md): the API errors you are likely to meet first.

## Delivery events

Bounces, complaints, opens and clicks reach you as webhooks. Verify them with the SDK's `verify()`,
described in the
[`@mailkube/mailkube-node` README](https://github.com/mailkube/mailkube-node#verify-webhooks).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup and the gates every change must
pass, and [`.rules/NODEMAILER_INTEGRATION.md`](.rules/NODEMAILER_INTEGRATION.md) before changing
how a field is mapped. Security issues: see [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE) © 2026 Mail Tactic Corporation
