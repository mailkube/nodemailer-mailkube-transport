/**
 * What `sendMail()` resolves with: Nodemailer's envelope and Mailkube's acknowledgement.
 */
import type { Email } from "@mailkube/mailkube-node";

/** The envelope Nodemailer derives from the message: `from`, and every recipient, Bcc included. */
export interface MailkubeEnvelope {
  /** The envelope sender, or `false` when the message has none. */
  from: string | false;
  /** Every recipient of the message. */
  to: string[];
}

/**
 * The result of a send.
 *
 * A standalone type rather than Nodemailer's `SentMessageInfo`, whose `messageId` is required:
 * the API may return no Message-ID, and the transport never reports one Mailkube did not assign.
 */
export interface MailkubeSentMessageInfo {
  /** Nodemailer's envelope. */
  envelope: MailkubeEnvelope;
  /** The Message-ID Mailkube assigned, when the API returns one. */
  messageId?: string;
  /** Every envelope recipient: the API accepts or refuses a message whole. */
  accepted: string[];
  /** Always empty, for the same reason. */
  rejected: string[];
  /** The accepted message's id, for the Mailkube API and its webhooks. */
  id: string;
  /** True when this answer replays an earlier send with the same `idempotencyKey`. */
  idempotentReplayed: boolean;
  /** True when the send was accepted for later delivery. */
  isScheduled: boolean;
  /** The scheduled email's status, on a scheduled send only. */
  status?: string;
  /** When the send is due, on a scheduled send only. */
  scheduledAt?: string;
  /** The batch the send was grouped under, on a scheduled send only. */
  batchId?: string;
}

/**
 * Build the result of a send from the API's answer.
 * @param email - The SDK's acknowledgement.
 * @param envelope - `mail.data.envelope` after `normalize()`.
 * @returns The result, with the optional fields present only when set.
 */
export function toSentMessageInfo(
  email: Email,
  envelope: MailkubeEnvelope,
): MailkubeSentMessageInfo {
  const { id, messageId, idempotentReplayed, isScheduled, status, scheduledAt, batchId } = email;
  const optional = { messageId, status, scheduledAt, batchId };
  return {
    envelope,
    accepted: [...envelope.to],
    rejected: [],
    id,
    idempotentReplayed,
    isScheduled,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
  };
}
