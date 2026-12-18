# Troubleshooting

## Check the key before the first send

Call `verify()` when the application starts. A bad key then fails there, with `EAUTH`, instead of on
the first email someone was waiting for.

```mermaid
sequenceDiagram
    participant App as Application
    participant T as Transporter
    participant API as Mailkube API

    App->>T: verify()
    T->>API: GET /api-keys/me
    alt the key can send
        API-->>T: 200 with the key's domain and organization
        T-->>App: true
        App->>T: sendMail(message)
    else the key is refused
        API-->>T: 403 invalid_api_key
        T-->>App: EAUTH, permanent true
    end
```

## `invalid_api_key` (`EAUTH`)

The key is wrong, revoked, or belongs to an organization or domain that cannot send yet. Check
which key the process actually reads: an `apiKey` option wins over `MAILKUBE_API_KEY`.

## `from_domain_not_allowed`

The `from` address is not on the domain the key was created for. Each key sends from one domain;
use that domain's key, or a second transporter with it.

## `missing_required_field`

`from`, `to` or `subject` is missing, and the API's message names which. A Bcc-only message lands
here too, since the API requires a `to`.

## `max_recipients_exceeded`

More than 50 addresses in `to`. Split the send, or move recipients who need not see each other to
`bcc`. Nodemailer's own `maxRecipients` gives `EMAXRECIPIENTS` before any request.

## A header refused

`Mailkube cannot send headers.X-Tag with more than one value` and
`Mailkube cannot send headers as a list` come from the transport: give one value per name, in an
object. An API refusal of a header (more than 20, a name outside letters, digits and hyphens, a
value over 998 characters) arrives as `EMESSAGE` with the API's `errorName`.

## `body_content_rejected` or `link_reputation_blocked`

The body scan refused the message: it links to more than 20 domains, or to a blocklisted one.
Retrying the same message gives the same answer.

## `EFILEACCESS` or `EURLACCESS`

Nodemailer refused to read an attachment or body from a path or URL, because `disableFileAccess` or
`disableUrlAccess` is set. Pass the content itself instead.

## `Mailkube cannot send ...`

A field the API has no room for: `raw`, `envelope`, `sender`, `alternatives`, `amp`, `watchHtml`,
`icalEvent`, `messageId`, `date`, an attachment's `raw` or `headers`, or an address group. The
message names the field and why; [message-mapping.md](message-mapping.md#refused) lists them all.

## An inline image shows as a file

A `cid:` image is sent as an ordinary attachment, since the API's attachments carry no content id.
Host the image and reference it by URL.
