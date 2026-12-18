# Errors

A failed send rejects `sendMail()`, or calls its callback, with an error carrying Nodemailer's
`code`. Errors from the API and the transport are `MailkubeTransportError`s with these fields:

| Field | Meaning |
| --- | --- |
| `code` | Nodemailer's code: `EAUTH`, `EMESSAGE`, `ECONNECTION`, `ETIMEDOUT` |
| `permanent` | `true` when sending the same message again gets the same answer; unset when no answer came back |
| `statusCode` | the HTTP status of an API refusal |
| `errorName` | the API's error name, such as `from_domain_not_allowed` |
| `retryAfter` | on a 429, the seconds to wait |
| `requestId` | the API's request id, for support |
| `cause` | the SDK error it was translated from |

`responseCode` stays unset. In Nodemailer it holds an SMTP reply code, and reading an HTTP 422 as an
SMTP 4xx would mean "try later", the opposite of what the API said.

Check `err.code`, not `instanceof MailkubeTransportError`: the ESM and CommonJS builds each define
the class, so `instanceof` fails when the two meet in one process.

## From the SDK to Nodemailer

```mermaid
flowchart TD
    E["the send failed"] --> A{"signal aborted?"}
    A -- yes --> AB["EABORT, cause is the signal's reason"]
    A -- no --> N{"already has a Nodemailer code?"}
    N -- yes --> P["passed through: EFILEACCESS, EURLACCESS, a refusal"]
    N -- no --> H{"the API answered?"}
    H -- "403" --> AU["EAUTH, permanent"]
    H -- "429, 5xx, concurrent idempotent request" --> T["EMESSAGE, transient"]
    H -- "any other status" --> M["EMESSAGE, permanent"]
    H -- "no answer" --> C{"the SDK's timeout?"}
    C -- yes --> TO["ETIMEDOUT"]
    C -- no --> CO["ECONNECTION"]
    H -- "refused before sending" --> SE["EMESSAGE, permanent"]
```

| What happened | `code` | `permanent` |
| --- | --- | --- |
| 403 `invalid_api_key` | `EAUTH` | `true` |
| 409 `concurrent_idempotent_requests` | `EMESSAGE` | `false` |
| 429 `rate_limit_exceeded` | `EMESSAGE`, with `retryAfter` | `false` |
| 5xx | `EMESSAGE` | `false` |
| any other 4xx, such as 422 `from_domain_not_allowed` | `EMESSAGE` | `true` |
| the SDK's timeout (`timeoutMs`) | `ETIMEDOUT` | unset |
| the network failed | `ECONNECTION` | unset |
| a refused field, or a value the SDK cannot send | `EMESSAGE` | `true` |
| the signal aborted | `EABORT` | unset |

## Cancellation

Pass an `AbortSignal` as the message's `signal`. The transport registers its listener before
`send()` returns, so an abort at any point settles the send at once with `EABORT`, its `cause` the
signal's reason: while Nodemailer reads a file or a stream, the request is never made; while the
request is in flight, it is aborted.

```js
const controller = new AbortController();
setTimeout(() => controller.abort(new Error("Job cancelled")), 5_000);

await transporter.sendMail({ ...message, signal: controller.signal });
```

An abort during the request does not prove the message was not accepted: the API may have taken it
before the connection closed. Retry with the same `idempotencyKey` to find out without sending it
twice.

## Retrying safely

The transport never retries. Retry the transient errors, `permanent === false`, with the same
`idempotencyKey`, and after `retryAfter` seconds when it is set:

```mermaid
sequenceDiagram
    participant App as Application
    participant T as Transporter
    participant API as Mailkube API

    App->>T: sendMail with idempotencyKey order-1234-shipped
    T->>API: POST /emails
    API-->>T: 429 rate_limit_exceeded, Retry-After 7
    T-->>App: EMESSAGE, permanent false, retryAfter 7
    App->>App: wait 7 seconds
    App->>T: sendMail, same message and key
    T->>API: POST /emails
    API-->>T: 200
    T-->>App: info, idempotentReplayed false
```

When the first attempt did reach the API, the retry is answered from it and
`info.idempotentReplayed` is `true`; either way the message goes out once.

```js
async function send(message, attempts = 3) {
  try {
    return await transporter.sendMail(message);
  } catch (err) {
    if (err.permanent !== false || attempts === 1) throw err;
    await new Promise((resolve) => setTimeout(resolve, (err.retryAfter ?? 1) * 1000));
    return send(message, attempts - 1);
  }
}
```

The loop retries only errors marked transient, leaving `ECONNECTION` and `ETIMEDOUT`, whose
`permanent` is unset, to your judgement: with an `idempotencyKey`, retrying them is safe too.
