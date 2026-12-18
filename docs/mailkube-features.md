# Mailkube features

Options with no Nodemailer equivalent go under the message's `mailkube` key. They are the SDK's own
send fields, passed as given; any other key under `mailkube` is ignored.

| Option | Wire field | What it does |
| --- | --- | --- |
| `tags` | `tags` | `{ name, value }` pairs to filter, export and dashboard sends by; they ride along on webhooks |
| `topic` | `topic` | the slug of the mailing-list topic the send is attributed to |
| `templateId` | `template_id` | the UUID of a saved template, rendered instead of `html` and `text` |
| `templateVersion` | `template_version` | a version number, or `"latest"` |
| `variables` | `variables` | the values of the template's placeholders |
| `scheduledAt` | `scheduled_at` | deliver later: an ISO-8601 time with an offset, or a `Date` |
| `batchId` | `batch_id` | a label grouping scheduled sends |
| `idempotencyKey` | the `Idempotency-Key` header | send the same message once, however often it is retried |

## Templates

```js
await transporter.sendMail({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Welcome",
  mailkube: {
    templateId: "6f1c2d3e-0000-4000-8000-000000000001",
    templateVersion: "latest",
    variables: { name: "Ann" },
  },
});
```

A template with `html` or `text` set as well is the API's to refuse; the transport passes both on.

## Scheduling

```mermaid
sequenceDiagram
    participant App as Application
    participant T as Transporter
    participant API as Mailkube API
    participant SDK as mailkube-node client

    App->>T: sendMail with mailkube.scheduledAt and batchId
    T->>API: POST /emails with scheduled_at and batch_id
    API-->>T: id, status scheduled, scheduled_at, batch_id
    T-->>App: info.isScheduled true, info.id
    Note over App,API: later, before it is due
    App->>SDK: scheduledEmails.list or batches.cancel(batchId)
    SDK->>API: manage the pending sends
```

`info.isScheduled` is `true`, and `info.status`, `info.scheduledAt` and `info.batchId` are set.
To list, read, change or cancel a pending send, use the SDK's `client.scheduledEmails` with
`info.id`, or `client.scheduledEmails.batches` with the batch label.

## Idempotency

With `idempotencyKey` set, a retry of the same send is answered from the first one: the message goes
out once, and the retry's `info.idempotentReplayed` is `true`. Derive the key from the event that
caused the email, such as `order-1234-shipped`, so a crashed worker that runs again reuses it.

Never set `idempotencyKey` in Nodemailer's `defaults`. Defaults are copied onto every message, so
every message would share the key: the first is sent, and each different one after it fails with
`409 invalid_idempotent_request`.

## TypeScript

Nodemailer's message type has no `mailkube` key, so an inline object literal with one is an
excess-property error. Type the object you hold instead:

```ts
import type { MailDefaults, SendMailOptions } from "nodemailer";
import type { WithMailkube } from "nodemailer-mailkube-transport";

const defaults: WithMailkube<MailDefaults> = {
  from: "hello@yourdomain.com",
  mailkube: { topic: "orders" },
};

const message: WithMailkube<SendMailOptions> = {
  to: "customer@example.com",
  subject: "Your order shipped",
  text: "It is on its way.",
  mailkube: { tags: [{ name: "kind", value: "shipping" }] },
};
```

`MailkubeMessageOptions` is the type of the `mailkube` key on its own, and
`createTransport(mailkubeTransport())` gives a `Transporter<MailkubeSentMessageInfo>`.
