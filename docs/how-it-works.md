# How it works

One `sendMail()` makes one HTTPS request. Nodemailer does what it always does up to the point where
an SMTP transport would open a socket; this transport takes over there and calls the Mailkube SDK.

```mermaid
sequenceDiagram
    participant App as Application
    participant Mail as Nodemailer Mail
    participant T as MailkubeTransport
    participant SDK as mailkube-node
    participant API as Mailkube API

    App->>Mail: sendMail(message)
    Mail->>Mail: defaults, plugins, maxRecipients, compile headers
    Mail->>T: send(mail, done)
    T->>T: refuse fields Mailkube cannot send
    T->>Mail: mail.normalize()
    Mail-->>T: resolved bodies, attachments, addresses
    T->>T: map to SendEmailParams
    T->>SDK: emails.send(params)
    SDK->>API: POST /emails
    API-->>SDK: 200 with id and message_id
    SDK-->>T: Email
    T-->>Mail: done(null, info)
    Mail-->>App: info
```

The refusal check runs on the raw message, before `normalize()`, so a refused send reads no file
and fetches no URL. The one exception is an address group, which only exists once `normalize()` has
parsed the addresses.

`done` is called once, from a microtask. A callback of yours that throws therefore escapes as it
would from any Nodemailer transport, rather than being caught by the transport and reported a
second time.

## Module map

| File | Job |
| --- | --- |
| `src/transport.ts` | `MailkubeTransport`: refuse, normalize, map, send, translate, settle once. The only file that touches Nodemailer's `mail` |
| `src/config.ts` | transport options to the SDK client, with the `User-Agent` suffix |
| `src/refusals.ts` | the fields Mailkube cannot honour, refused on the raw message |
| `src/payload.ts` | the normalized message to `SendEmailParams`, through the three modules below |
| `src/addresses.ts` | `{ name, address }` to `"Name" <address>`; address groups refused |
| `src/attachments.ts` | one normalized attachment to the SDK's `Attachment` |
| `src/headers.ts` | the caller's headers and Nodemailer's own, merged by lowercase name |
| `src/cancellation.ts` | the abort listener on `mail.data.signal`, and the `EABORT` error |
| `src/errors.ts` | `MailkubeTransportError`, and SDK errors to Nodemailer's codes |
| `src/result.ts` | the SDK's `Email` to what `sendMail()` resolves with |

Everything but `transport.ts` takes and returns plain values, and Nodemailer is imported as types
only, so the built package carries no Nodemailer code of its own.
