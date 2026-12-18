/**
 * Normalized Nodemailer addresses to the strings the API parses back.
 *
 * `mail.normalize()` has already parsed every address field into `{ name, address }` objects and
 * punycoded internationalized domains; this module only writes them out again.
 */
import type { Address } from "nodemailer";

import { refusal } from "./errors.js";

/**
 * Write one address as `"Name" <address>`, or the bare address when there is no name.
 *
 * The display name is always quoted, with `\` and `"` escaped, so a comma or a quote in it cannot
 * turn one address into two when the API parses it back.
 * @param entry - One normalized address.
 * @returns The address string.
 * @throws {MailkubeTransportError} `EMESSAGE` for an address group, which the API has no syntax for.
 */
export function formatAddress(entry: Address): string {
  if (entry.group) {
    throw refusal(
      "an address group",
      "the API takes addresses, never an address group; list the members instead",
    );
  }
  const address = entry.address ?? "";
  if (!entry.name) {
    return address;
  }
  return `"${entry.name.replace(/[\\"]/g, "\\$&")}" <${address}>`;
}

/**
 * Write a normalized address list.
 * @param list - The normalized list, a single address, or nothing.
 * @returns The address strings, or `undefined` when there are none, so the field stays off the wire.
 */
export function formatAddresses(
  list: Address | Address[] | null | undefined,
): string[] | undefined {
  const entries = list ? [list].flat() : [];
  return entries.length > 0 ? entries.map(formatAddress) : undefined;
}
