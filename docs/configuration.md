# Configuration

`mailkubeTransport(options)` takes the SDK client's options. Each is passed on only when set, so an
unset one falls back to the SDK's own default.

| Option | Default | Meaning |
| --- | --- | --- |
| `apiKey` | `MAILKUBE_API_KEY` | the Mailkube API key |
| `baseUrl` | `MAILKUBE_BASE_URL`, then `https://api.mailkube.com/mta/v1/` | the API base URL |
| `timeoutMs` | `30000` | per-request timeout; a timeout fails the send with `ETIMEDOUT` |
| `fetch` | the global `fetch` | a `fetch` to use instead, instrumented or stubbed |
| `logger` | silent | an object with `debug(message, fields)`, for the SDK's debug events |

```js
const transporter = nodemailer.createTransport(
  mailkubeTransport({ apiKey: process.env.MAILKUBE_API_KEY, timeoutMs: 10_000 }),
);
```

The key and the base URL resolve like this:

```mermaid
flowchart TD
    A["mailkubeTransport(options)"] --> B{"options.apiKey set?"}
    B -- yes --> K["use it"]
    B -- no --> C{"MAILKUBE_API_KEY set?"}
    C -- yes --> K
    C -- no --> E["throws MailkubeError naming MAILKUBE_API_KEY"]
    K --> D{"options.baseUrl set?"}
    D -- yes --> U["use it"]
    D -- no --> F{"MAILKUBE_BASE_URL set?"}
    F -- yes --> U
    F -- no --> G["https://api.mailkube.com/mta/v1/"]
```

A missing key throws from `mailkubeTransport()` itself, so the application fails at startup, before
any send.

## User-Agent

Every request carries the SDK's token followed by this package's, for example
`mailkube-node/1.3.1 nodemailer-mailkube-transport/1.0.0`. The suffix is fixed; it is not an option.

## Two accounts

One transport holds one key. Two accounts are two transporters:

```js
const billing = nodemailer.createTransport(mailkubeTransport({ apiKey: process.env.BILLING_KEY }));
const marketing = nodemailer.createTransport(mailkubeTransport({ apiKey: process.env.NEWS_KEY }));
```

## verify(), close() and isIdle()

`transporter.verify()` makes one `GET /api-keys/me` and resolves `true`, or rejects with the
translated error, `EAUTH` for a key the API refuses. It counts as a use of the key. The callback
form, `transporter.verify((err, success) => ...)`, works too.

`close()` has nothing to release, since there is no pool or open connection, and `isIdle()` is
always `true`. Both exist so Nodemailer answers them instead of logging a missing-method warning.

## Logging

The SDK is silent by default. Pass a `logger`, or set `MAILKUBE_LOG=debug`, to see the method, URL,
status and request id of each call. Bodies are never logged, and `Authorization` and
`Idempotency-Key` are masked.

```js
mailkubeTransport({ logger: { debug: (message, fields) => console.debug(message, fields) } });
```

Nodemailer's own `logger` option is separate and logs Nodemailer's side of the send.
