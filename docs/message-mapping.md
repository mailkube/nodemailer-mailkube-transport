# Message mapping

Every Nodemailer field meets one of five fates. Nodemailer may enforce it before the transport runs,
the transport may refuse it, map it, degrade it, or ignore it as meaningless over HTTP.

```mermaid
flowchart TD
    F["a field of the message"] --> R{"one Mailkube cannot honour?"}
    R -- yes --> X["refused: EMESSAGE, nothing read or sent"]
    R -- no --> N["Nodemailer resolves it: files, URLs, streams, addresses"]
    N --> G{"an address group?"}
    G -- yes --> X2["refused: EMESSAGE, nothing sent"]
    G -- no --> M{"has an API field?"}
    M -- yes --> S["mapped to the request"]
    M -- "inline image" --> D["degraded to an ordinary attachment"]
    M -- "SMTP or MIME only" --> I["ignored"]
```

## Mapped

| Nodemailer | Mailkube | Notes |
| --- | --- | --- |
| `from` | `from` | `"Name" <address>`, the name always quoted with `\` and `"` escaped; the bare address when there is no name |
| `to`, `cc`, `bcc` | `to`, `cc`, `bcc` | lists; IDN domains arrive punycoded from Nodemailer; Bcc never appears in a header |
| `replyTo` | `reply_to` | list |
| `subject` | `subject` | |
| `text`, `html` | `text`, `html` | strings, Buffers, streams, paths, URLs, all resolved by Nodemailer |
| `attachments[]` | `attachments[]` | `filename`, content and `contentType`, as Nodemailer resolved them |
| `headers` | `headers` | names lowercased; one value per name, plain or `{ prepared, value }` |
| `inReplyTo`, `references` | `headers["in-reply-to"]`, `headers.references` | encoded by Nodemailer, angle brackets included |
| `list` | `headers["list-*"]` | built by Nodemailer |
| `priority` | `x-priority`, `x-msmail-priority`, `importance` | read from the compiled message |
| `xMailer` | `headers["x-mailer"]` | read from the compiled message |
| `otp` | `headers["otp-token"]` | read from the compiled message |
| `signal` | the request's signal | see [errors.md](errors.md#cancellation) |
| `mailkube.*` | `tags`, `topic`, `template_id`, ... | see [mailkube-features.md](mailkube-features.md) |

A `from`, `to` or `subject` left empty is sent absent, and the API answers
`missing_required_field` naming it.

## Attachments

Nodemailer reads the content from wherever it is (`content`, `path`, `href`, a stream, a data URI)
and decodes any `encoding` it knows, `hex` included. A Buffer becomes base64, which is sent as is;
text is sent as UTF-8 bytes. When `filename` or `contentType` is missing, Nodemailer derives them
(`attachment-1.pdf`, `application/pdf`).

An attachment with empty content is refused: Nodemailer hands it back without content, and the
transport will not guess.

## Inline images

An attachment with a `cid`, or `contentDisposition: "inline"`, or one made by `attachDataUrls`, is
sent as an ordinary attachment. The API's attachments carry no content id, so the recipient sees a
file and the HTML's `<img src="cid:...">` is broken. Host the image and link it instead.

## Headers

Header names are case-insensitive on the wire, so every name is lowercased and the sets merge by
that name, the last one winning, in Nodemailer's own order:

1. your `headers`;
2. the `List-*` headers from `list`;
3. `References` and `In-Reply-To` from `references` and `inReplyTo`;
4. the headers Nodemailer sets on the compiled message: `X-Priority`, `X-MSMail-Priority`,
   `Importance`, `X-Mailer`, `OTP-Token`.

That is the header set an SMTP send would carry. A `References` you write in `headers` is sent as
written unless `references` is also set.

## Honoured by Nodemailer

`disableFileAccess`, `disableUrlAccess`, `maxRecipients`, `defaults` and a signal already aborted
are handled before the transport runs, with Nodemailer's own errors (`EFILEACCESS`, `EURLACCESS`,
`EMAXRECIPIENTS`, `EABORT`).

## Ignored

Mailkube builds, encodes and DKIM-signs the MIME message itself, so these mean nothing over the API
and are ignored: `dkim`, `_dkim`, `dsn`, `requireTLSExtensionEnabled`, `auth`, `ses`, `encoding`,
`textEncoding`, `newline`, `boundaryPrefix`, `baseBoundary`, `normalizeHeaderKey`, and an
attachment's `contentTransferEncoding`.

## Refused

The send fails with `MailkubeTransportError`, `code: "EMESSAGE"`, `permanent: true`, and a message
naming the field. Dropping any of these would change who receives the message or what they read.

| Field | Why |
| --- | --- |
| `raw`, `attachments[].raw` | the API takes fields, never a MIME message |
| `envelope` | the envelope comes from `to`, `cc` and `bcc`; there is no separate MAIL FROM or RCPT TO |
| `sender` | the API has no Sender field |
| `alternatives`, `amp`, `watchHtml` | the API sends `text` and `html` only |
| `icalEvent` | the same; attach the `.ics` file as an attachment instead |
| `messageId`, `date` | Mailkube assigns both |
| `attachments[].headers` | the API has no per-attachment headers |
| a header with more than one value, or `headers` as a list of `{ key, value }` | one value per name |
| an address group (`Team: a@example.com, b@example.com;`) | the API has no group syntax; list the members |

## API limits

The API checks these and refuses the send with its own error (`422`): at most 50 addresses in
`to`, a subject of at most 255 characters, at most 20 custom headers, header names of 1 to 64
letters, digits and hyphens, and header values of at most 998 characters on one line. A custom
header named `from`, `to`, `cc`, `bcc`, `subject`, `reply-to`, `mime-version`, `content-type` or
`content-transfer-encoding` is dropped by the API; set those through the message's own fields.
